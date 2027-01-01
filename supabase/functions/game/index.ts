// The only writer of live games: every move, clock and result is decided here.
import { Chess } from 'chess.js';
import { createClient } from '@supabase/supabase-js';
import { type Color, type Outcome, other, outcomeOf, timeoutOutcome, winFor } from './rules.ts';
import {
  isFast, mateOutcome, parseSetup, pauseFor, playToken, replayStand, rollLoveTrain, standOutcome, START, startState, STOP_MS, turnOfFen, writeStandPgn,
} from './stand.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-supabase-api-version, x-region',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const fail = (error: string, status = 400) => json({ error }, status);

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

const ACTIONS = ['move', 'resign', 'offer_draw', 'accept_draw', 'decline_draw', 'claim_timeout', 'accept_mate'];
/** Extra time for a last action in stopped time to travel over the network. */
const STOP_GRACE_MS = 1500;

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const token = req.headers.get('Authorization')?.replace(/^Bearer /, '') ?? '';
    // Checks the signature against cached keys, without a round trip per move.
    const { data: auth } = await db.auth.getClaims(token).catch(() => ({ data: null }));
    const userId = auth?.claims?.sub;
    if (!userId) return fail('not_authenticated', 401);

    const { game_id, action, move, ply } = await req.json();
    if (typeof game_id !== 'string' || !ACTIONS.includes(action)) return fail('bad_request');

    const { data: g, error } = await db.from('games').select('*').eq('id', game_id).maybeSingle();
    if (error || !g) return fail('not_found', 404);
    const me: Color | null = g.white_id === userId ? 'w' : g.black_id === userId ? 'b' : null;
    if (!me) return fail('not_a_player', 403);
    if (g.status !== 'active') return fail('game_over', 409);

    const chess = new Chess();
    const setup = parseSetup(g.stand ?? '');
    const played = g.stand ? replayStand(g.moves, startState(START, setup)) : null;
    let stand = played?.state ?? null;
    let moves: string[] = g.moves;
    if (!stand) for (const san of g.moves) chess.move(san);
    const turn = stand ? turnOfFen(stand.fen) : chess.turn() as Color;

    const now = Date.now();
    const clock: Record<Color, number> = { w: g.white_ms, b: g.black_ms };
    clock[turn] = Math.max(0, clock[turn] - Math.max(0, now - Date.parse(g.last_move_at)));

    const finish = async (o: Outcome) => {
      const { data: names } = await db.from('profiles').select('id, username').in('id', [g.white_id, g.black_id]);
      const name = (id: string) => names?.find((p: { id: string }) => p.id === id)?.username ?? '?';
      const headers: Record<string, string> = {
        Event: 'Online game', Date: g.created_at.slice(0, 10).replaceAll('-', '.'),
        White: name(g.white_id), Black: name(g.black_id),
        Result: o.result, TimeControl: g.time_control, Termination: o.reason,
      };
      for (const k in headers) chess.setHeader(k, headers[k]);
      const { data: ok, error } = await db.rpc('finish_game', {
        p_id: g.id, p_version: g.version, p_moves: moves,
        p_white_ms: Math.round(clock.w), p_black_ms: Math.round(clock.b),
        p_result: o.result, p_reason: o.reason, p_pgn: stand ? writeStandPgn(moves, headers, setup) : chess.pgn(),
      });
      if (error) throw error;
      return ok ? json({ ok: true }) : fail('conflict', 409);
    };
    const update = async (patch: Record<string, unknown>) => {
      const { data, error } = await db.from('games')
        .update({ ...patch, version: g.version + 1 })
        .eq('id', g.id).eq('version', g.version).eq('status', 'active').select('id');
      if (error) throw error;
      return data?.length ? json({ ok: true }) : fail('conflict', 409);
    };
    const playStand = async (token: string) => {
      const { state, ply } = playToken(stand!, token);
      stand = state;
      moves = [...moves, ply.token];
      const pause = pauseFor(ply, isFast(g.time_control));
      // The New Valentine and stopped time leave the turn with the same player: no increment.
      const handsOver = turnOfFen(state.fen) !== turn;
      if (handsOver) clock[turn] += g.increment_ms;
      const over = standOutcome(state);
      if (over && over !== 'rescue') return await finish(over);
      const from = !state.stop ? now : ply.ability === 'zw' ? now + STOP_MS : Math.max(now, Date.parse(g.last_move_at));
      return await update({
        moves, white_ms: Math.round(clock.w), black_ms: Math.round(clock.b),
        last_move_at: new Date(from + pause).toISOString(),
        draw_offer: handsOver && g.draw_offer !== turn ? null : g.draw_offer,
      });
    };
    // Before both sides have moved, leaving a game does not count.
    const early = played ? new Set(played.plies.map((p) => p.color)).size < 2 : g.moves.length < 2;
    const aborted: Outcome = { result: '*', reason: 'aborted' };

    // A flag that has already fallen beats whatever was requested.
    if (clock[turn] <= 0) return await finish(early ? aborted : timeoutOutcome(stand?.fen ?? chess.fen(), turn));

    // Stand games: a mated player may answer with an ability while their clock runs, or give in.
    if (action === 'accept_mate' && stand && turn === me && standOutcome(stand) === 'rescue') {
      return await finish(mateOutcome(stand));
    }

    // While time is stopped, last_move_at lies ahead: it is the moment time starts again, and
    // no clock runs before it. Whoever writes first after that moment starts time again.
    const stopEnds = Date.parse(g.last_move_at);
    if (stand?.stop && ((action === 'claim_timeout' && now >= stopEnds) || (action === 'move' && now > stopEnds + STOP_GRACE_MS))) {
      return await playStand('ZE');
    }

    switch (action) {
      case 'move': {
        if (turn !== me) return fail('not_your_turn', 409);
        if (ply !== g.moves.length) return fail('conflict', 409);
        if (stand) {
          // Love Train's random results are rolled here, never by the player.
          const token = String(move).startsWith('LT') ? rollLoveTrain(stand) : String(move);
          try {
            playToken(stand, token!);
          } catch {
            return fail('illegal_move', 422);
          }
          return await playStand(token!);
        }
        try {
          chess.move(move);
        } catch {
          return fail('illegal_move', 422);
        }
        moves = chess.history();
        const over = outcomeOf(chess as Parameters<typeof outcomeOf>[0]);
        clock[me] += g.increment_ms;
        if (over) return await finish(over);
        return await update({
          moves,
          white_ms: Math.round(clock.w),
          black_ms: Math.round(clock.b),
          last_move_at: new Date(now).toISOString(),
          // Moving declines the opponent's offer; your own stays open.
          draw_offer: g.draw_offer === me ? me : null,
        });
      }
      case 'resign':
        return await finish(early ? aborted : { result: winFor(other(me)), reason: 'resign' });
      case 'offer_draw':
        if (g.draw_offer === other(me)) return await finish({ result: '1/2-1/2', reason: 'agreement' });
        // At most one offer per two full moves, so it can't be used to pester.
        if (early || g.draw_offer || (g.draw_offer_ply !== null && g.moves.length - g.draw_offer_ply < 4)) {
          return fail('draw_too_soon', 409);
        }
        return await update({ draw_offer: me, draw_offer_ply: g.moves.length });
      case 'accept_draw':
        if (g.draw_offer !== other(me)) return fail('no_draw_offer', 409);
        return await finish({ result: '1/2-1/2', reason: 'agreement' });
      case 'decline_draw':
        if (g.draw_offer !== other(me)) return fail('no_draw_offer', 409);
        return await update({ draw_offer: null });
      default:
        return fail('clock_running', 409);
    }
  } catch (e) {
    console.error(e);
    return fail('server_error', 500);
  }
});

// The only writer of live games: every move, clock and result is decided here.
import { Chess } from 'chess.js';
import { createClient } from '@supabase/supabase-js';
import { type Color, type Outcome, other, outcomeOf, timeoutOutcome, winFor } from './rules.ts';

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

const ACTIONS = ['move', 'resign', 'offer_draw', 'accept_draw', 'decline_draw', 'claim_timeout'];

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
    for (const san of g.moves) chess.move(san);
    const turn = chess.turn() as Color;

    const now = Date.now();
    const clock: Record<Color, number> = { w: g.white_ms, b: g.black_ms };
    clock[turn] = Math.max(0, clock[turn] - Math.max(0, now - Date.parse(g.last_move_at)));

    const finish = async (o: Outcome) => {
      const { data: names } = await db.from('profiles').select('id, username').in('id', [g.white_id, g.black_id]);
      const name = (id: string) => names?.find((p: { id: string }) => p.id === id)?.username ?? '?';
      chess.setHeader('Event', 'Online game');
      chess.setHeader('Date', g.created_at.slice(0, 10).replaceAll('-', '.'));
      chess.setHeader('White', name(g.white_id));
      chess.setHeader('Black', name(g.black_id));
      chess.setHeader('Result', o.result);
      chess.setHeader('TimeControl', g.time_control);
      chess.setHeader('Termination', o.reason);
      const { data: ok, error } = await db.rpc('finish_game', {
        p_id: g.id, p_version: g.version, p_moves: chess.history(),
        p_white_ms: Math.round(clock.w), p_black_ms: Math.round(clock.b),
        p_result: o.result, p_reason: o.reason, p_pgn: chess.pgn(),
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
    // Before both sides have moved, leaving a game does not count.
    const early = g.moves.length < 2;
    const aborted: Outcome = { result: '*', reason: 'aborted' };

    // A flag that has already fallen beats whatever was requested.
    if (clock[turn] <= 0) return await finish(early ? aborted : timeoutOutcome(chess.fen(), turn));

    switch (action) {
      case 'move': {
        if (turn !== me) return fail('not_your_turn', 409);
        if (ply !== g.moves.length) return fail('conflict', 409);
        try {
          chess.move(move);
        } catch {
          return fail('illegal_move', 422);
        }
        const over = outcomeOf(chess as Parameters<typeof outcomeOf>[0]);
        clock[me] += g.increment_ms;
        if (over) return await finish(over);
        return await update({
          moves: chess.history(),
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

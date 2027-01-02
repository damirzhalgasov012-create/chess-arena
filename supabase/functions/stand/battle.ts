// What a request does to an online battle with stands. Pure: the engine, the row and the time come in, the change goes out.
export type Side = 'w' | 'b';
export interface Act { k: string; a?: string; sq?: number; from?: number; to?: number; p?: number; r?: number; list?: number[] }
export interface Battle {
  white_stand: string; black_stand: string; cooldown: boolean; increment_ms: number; white_ms: number; black_ms: number;
  acts: Act[]; turn: Side; plies: number; hold: boolean; sos: boolean; pause_ms: number; last_at: string;
  draw_offer: Side | null; draw_offer_ply: number | null;
}
export interface Request { action: string; act?: unknown; seq?: unknown }
export type Outcome =
  | { error: string; status: number }
  | { patch: Partial<Battle>; late?: boolean }
  | { patch: Partial<Battle>; end: { result: string; reason: string } };

const GRACE = 1500; // how long the player's own browser may be late with "time flows again"
const MAX_ACTS = 4000;
const sq = (x: unknown) => (Number.isInteger(x) && (x as number) >= 0 && (x as number) < 64 ? (x as number) : undefined);

/** Keeps the known fields only, always in the same order, so that both sides can compare actions as text. */
export function clean(x: any): Act | null {
  if (!x || typeof x !== 'object') return null;
  if (x.k === 'stop' || x.k === 'go' || x.k === 'rewind') return { k: x.k };
  const [s, from, to] = [sq(x.sq), sq(x.from), sq(x.to)];
  if (x.k === 'move') return from === undefined || to === undefined ? null : { k: 'move', from, to, p: [2, 3, 4, 5].includes(x.p) ? x.p : 0 };
  if (x.k !== 'hit' || typeof x.a !== 'string' || x.a.length > 12) return null;
  const a: Act = { k: 'hit', a: x.a };
  if (s !== undefined) a.sq = s;
  if (from !== undefined) a.from = from;
  if (to !== undefined) a.to = to;
  if (typeof x.r === 'number' && x.r >= 0 && x.r < 1) a.r = x.r;
  if (Array.isArray(x.list)) { const l = x.list.slice(0, 8).map(sq); if (l.includes(undefined)) return null; a.list = l as number[]; }
  return a;
}

const num = (t: Side) => (t === 'w' ? 1 : -1);
const win = (w: number) => (w > 0 ? '1-0' : w < 0 ? '0-1' : '1/2-1/2');

/** Time the effects of an action take on the players' screens; it costs nobody anything. */
function effects(ev: any): number {
  let ms = ev.k === 'move' ? 300 : ev.k === 'stop' || ev.a === 'erase' ? 3500 : 2600;
  if (ev.dodge) ms += 1000;
  if (ev.fell) ms += 800 * ev.fell.length;
  if (ev.grown) ms += 1200;
  return ms;
}

export function resolve(Core: any, g: Battle, me: Side, req: Request, now: number, random = Math.random): Outcome {
  let S = Core.start({ white: g.white_stand === 'none' ? null : g.white_stand, black: g.black_stand === 'none' ? null : g.black_stand, cooldown: g.cooldown });
  for (const a of g.acts) S = Core.play(S, a).S;
  const acts = g.acts.slice(), turn = g.turn, elapsed = Math.max(0, now - Date.parse(g.last_at)), over = elapsed - g.pause_ms;
  const clock = { w: g.white_ms, b: g.black_ms };
  if (over > 0) clock[turn] = Math.max(0, clock[turn] - over);
  let plies = g.plies;
  const fail = (error: string, status = 409): Outcome => ({ error, status });
  const now_ = () => ({ acts, turn: (S.t > 0 ? 'w' : 'b') as Side, plies, white_ms: Math.round(clock.w), black_ms: Math.round(clock.b) });
  const end = (result: string, reason: string): Outcome => ({ patch: now_(), end: { result, reason } });
  // Before both sides have moved, leaving a battle does not count.
  const early = g.plies < 2, aborted = () => end('*', 'aborted');

  /** Plays an action; `free` is the time after it that costs nothing. */
  const play = (a: Act, extra: Partial<Battle> = {}): Outcome => {
    const was = S, r = Core.play(S, a), spare = Math.max(0, -over); S = r.S; acts.push(a);
    let ms = effects(r.ev);
    if (S.vision?.done) { S = Core.play(S, { k: 'rewind' }).S; acts.push({ k: 'rewind' }); ms += 2000; }
    if (S.t !== was.t) { plies++; clock[turn] += g.increment_ms; }
    const res = Core.result(S);
    if (res) return end(win(res.win), res.why);
    const hold = !!S.stop, sos = !hold && S.st[S.t] === 'd4c' && Core.mated(S);
    // Stopped time and the last ten seconds of D4C have a fixed length, whatever is done in them.
    if (hold) ms = was.stop ? spare + (a.k === 'move' ? 0 : ms) : ms + Core.STANDS[S.st[S.t]].ms + 2500;
    else if (sos) ms = (g.sos && S.t === was.t ? spare : Core.MATE_MS + 1500) + ms;
    return { patch: { ...now_(), hold, sos, pause_ms: ms, last_at: new Date(now).toISOString(), ...extra } };
  };

  if (clock[turn] <= 0) { if (early) return aborted(); const f = Core.flag(S); return end(win(f.win), f.why); }
  if (g.sos && over > 0) return end(win(-num(turn)), 'mate');
  const a = req.action === 'act' ? clean(req.act) : null;
  if (S.stop && over > GRACE && a?.k !== 'go') return { ...play({ k: 'go' }), late: true } as Outcome;

  switch (req.action) {
    case 'act': {
      if (!a || a.k === 'rewind') return fail('bad_request', 400);
      if (turn !== me) return fail('not_your_turn');
      if (req.seq !== acts.length || acts.length >= MAX_ACTS) return fail('conflict');
      if (a.a === 'train') a.r = random(); else delete a.r; // luck belongs to the server
      // Acting declines the opponent's offer; your own stays open.
      try { return play(a, { draw_offer: g.draw_offer === me ? me : null }); } catch { return fail('illegal_move', 422); }
    }
    case 'resign':
      return early ? aborted() : end(win(-num(me)), 'resigned');
    case 'offer_draw':
      if (g.draw_offer && g.draw_offer !== me) return end('1/2-1/2', 'agreement');
      if (early || g.draw_offer || (g.draw_offer_ply !== null && g.plies - g.draw_offer_ply < 4)) return fail('draw_too_soon');
      return { patch: { draw_offer: me, draw_offer_ply: g.plies } };
    case 'accept_draw':
      return g.draw_offer && g.draw_offer !== me ? end('1/2-1/2', 'agreement') : fail('no_draw_offer');
    case 'decline_draw':
      return g.draw_offer && g.draw_offer !== me ? { patch: { draw_offer: null } } : fail('no_draw_offer');
    case 'claim_timeout':
      return fail('clock_running');
    default:
      return fail('bad_request', 400);
  }
}

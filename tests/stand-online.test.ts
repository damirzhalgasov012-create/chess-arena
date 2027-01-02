import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { type Battle, clean, resolve } from '../supabase/functions/stand/battle.ts';
// @ts-expect-error plain JavaScript
import Core from '../supabase/functions/stand/engine.js';

const T0 = Date.parse('2027-01-01T00:00:00Z');
const game = (more: Partial<Battle> = {}): Battle => ({
  white_stand: 'world', black_stand: 'd4c', cooldown: true, increment_ms: 2000, white_ms: 60000, black_ms: 60000, acts: [], turn: 'w',
  plies: 0, hold: false, sos: false, pause_ms: 1000, last_at: new Date(T0).toISOString(), draw_offer: null, draw_offer_ply: null, ...more });
const sq = Core.square;
const mv = (a: string, b: string) => ({ k: 'move', from: sq(a), to: sq(b) });
/** Plays actions one after another, each `gap` ms after the last. */
function go(g: Battle, acts: object[], gap = 1000) {
  let t = Date.parse(g.last_at);
  for (const act of acts) { t += gap; const o: any = resolve(Core, g, g.turn, { action: 'act', act, seq: g.acts.length }, t, () => 0.5); if (o.error) throw Error(o.error); g = { ...g, ...o.patch, over: o.end } as Battle; }
  return g as Battle & { over?: { result: string; reason: string } };
}
const ask = (g: Battle, me: 'w' | 'b', action: string, at: number, act?: object): any => resolve(Core, g, me, { action, act, seq: g.acts.length }, Date.parse(g.last_at) + at);

test('the server judges with exactly the engine of the page', () => {
  const page = readFileSync('public/stand/index.html', 'utf8').split('<script id="engine">\n')[1].split('</script>')[0].trim();
  expect(readFileSync('supabase/functions/stand/engine.js', 'utf8')).toContain(page);
});

test('only legal actions of the right side, in order, are accepted', () => {
  const g = game();
  expect(ask(g, 'b', 'act', 0, mv('e7', 'e5')).error).toBe('not_your_turn');
  expect(ask(g, 'w', 'act', 0, mv('e2', 'e5')).error).toBe('illegal_move');
  expect(ask(g, 'w', 'act', 0, { k: 'rewind' }).error).toBe('bad_request');
  expect(ask(g, 'w', 'act', 0, { k: 'hit', a: '__proto__', sq: 3 }).error).toBe('illegal_move');
  expect((resolve(Core, g, 'w', { action: 'act', act: mv('e2', 'e4'), seq: 3 }, T0) as any).error).toBe('conflict');
  expect(clean({ k: 'hit', a: 'muda', sq: 64, junk: 1, r: 5 })).toEqual({ k: 'hit', a: 'muda' });
});

test('clocks: the free time costs nothing, an increment comes with the end of a turn only', () => {
  let g = go(game(), [mv('e2', 'e4')], 3000);
  expect([g.white_ms, g.turn, g.plies]).toEqual([60000 - 2000 + 2000, 'b', 1]);
  g = go(g, [{ k: 'hit', a: 'collapse', sq: sq('e4') }], 1000);
  expect([g.turn, g.black_ms, g.pause_ms > 2000]).toEqual(['b', 60000 - 700, true]);
});

test('a stopped time has a fixed length, and the server ends it if the player does not', () => {
  const g = go(game(), [{ k: 'stop' }]);
  expect([g.hold, g.turn, g.white_ms]).toEqual([true, 'w', 60000]);
  expect(ask(g, 'b', 'claim_timeout', g.pause_ms).error).toBe('clock_running');
  const late = ask(g, 'w', 'act', g.pause_ms + 2000, { k: 'hit', a: 'muda', sq: sq('e7') });
  expect([late.late, late.patch.hold, late.patch.acts.at(-1)]).toEqual([true, false, { k: 'go' }]);
});

test('timeouts, resigning and draws', () => {
  const g = game({ plies: 4 });
  expect(ask(g, 'b', 'claim_timeout', 61001).end).toEqual({ result: '0-1', reason: 'time' });
  expect(ask(game(), 'b', 'claim_timeout', 61001).end.reason).toBe('aborted');
  expect(ask(g, 'b', 'resign', 0).end).toEqual({ result: '1-0', reason: 'resigned' });
  expect(ask(game(), 'b', 'resign', 0).end.result).toBe('*');
  const o = { ...g, ...ask(g, 'w', 'offer_draw', 0).patch };
  expect(ask(o, 'w', 'accept_draw', 0).error).toBe('no_draw_offer');
  expect(ask(o, 'b', 'accept_draw', 0).end.result).toBe('1/2-1/2');
  const d = { ...o, ...ask(o, 'b', 'decline_draw', 0).patch };
  expect(ask(d, 'w', 'offer_draw', 0).error).toBe('draw_too_soon');
});

test('D4C has ten seconds to escape from mate, the others lose at once', () => {
  const fool = [mv('f2', 'f3'), mv('e7', 'e5'), mv('g2', 'g4'), mv('d8', 'h4')];
  expect(go(game({ white_stand: 'none' }), fool).over).toEqual({ result: '0-1', reason: 'mate' });
  const g = go(game({ white_stand: 'd4c', black_stand: 'none' }), fool);
  expect([g.over, g.sos, g.turn]).toEqual([undefined, true, 'w']);
  expect(ask(g, 'b', 'claim_timeout', g.pause_ms - 10).error).toBe('clock_running');
  expect(ask(g, 'b', 'claim_timeout', g.pause_ms + 10).end).toEqual({ result: '0-1', reason: 'mate' });
  const saved = go(g, [{ k: 'hit', a: 'swap' }]);
  expect([saved.over, saved.sos]).toEqual([undefined, false]);
});

test('luck comes from the server, and a prophecy is wound back by it', () => {
  const g = go(game({ white_stand: 'kc', black_stand: 'none' }), [{ k: 'hit', a: 'epitaph' }, mv('e2', 'e4'), mv('e7', 'e5')]);
  expect([g.acts.at(-1), g.turn]).toEqual([{ k: 'rewind' }, 'w']);
});

test('whole battles of every pair of stands pass through the server', () => {
  const all = ['none', 'world', 'star', 'd4c', 'kc', 'tusk'];
  for (const white_stand of all) for (const black_stand of all) {
    let g = go(game({ white_stand, black_stand, white_ms: 9e6, black_ms: 9e6 }), []);
    let S = Core.start({ white: white_stand === 'none' ? null : white_stand, black: black_stand === 'none' ? null : black_stand });
    for (let i = 0; i < 8 && !g.over; i++) {
      for (const a of Core.think(S, 'easy', 10)) { const n = g.acts.length; g = go(g, [a], 200); for (const x of g.acts.slice(n)) S = Core.play(S, x).S; if (g.over) break; }
      expect(g.turn).toBe(S.t > 0 ? 'w' : 'b');
    }
  }
}, 60_000);

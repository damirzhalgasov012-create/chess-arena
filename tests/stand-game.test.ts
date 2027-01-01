import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Chess } from 'chess.js';

// The stand game is one self-contained page; its engine is the script with id "engine".
const html = readFileSync('public/stand/index.html', 'utf8');
const source = /<script id="engine">([\s\S]*?)<\/script>/.exec(html)![1];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const C: any = new Function(`${source}; return Core;`)();
const sq = C.square;
type State = { b: number[]; t: number; stop: { steps: number } | null; cd: Record<number, Record<string, number>> };
const world = (fen?: string, more = {}) => C.start({ white: 'world', fen, ...more });
const run = (S: State, ...acts: (string | object)[]): State => acts.reduce<State>((s, a) => {
  if (typeof a !== 'string') return C.play(s, a).S;
  if (a === 'stop' || a === 'go') return C.play(s, { k: a }).S;
  const hit = /^(\w+):(..)$/.exec(a);
  if (hit) return C.play(s, { k: 'hit', a: hit[1], sq: sq(hit[2]) }).S;
  return C.play(s, { k: 'move', from: sq(a.slice(0, 2)), to: sq(a.slice(2, 4)), p: a[4] ? ' pnbrq'.indexOf(a[4]) : 0 }).S;
}, S);
const at = (S: State, n: string) => S.b[sq(n)];

test('move generation matches the known position counts', () => {
  const count = (S: State, d: number): number => C.legal(S).reduce((n: number, m: object) => n + (d === 1 ? 1 : count(C.play(S, { k: 'move', ...m }).S, d - 1)), 0);
  expect(count(C.start(), 3)).toBe(8902);
  expect(count(C.start({ fen: 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1' }), 2)).toBe(2039);
  expect(count(C.start({ fen: '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1' }), 3)).toBe(2812);
  expect(count(C.start({ fen: 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1' }), 2)).toBe(264);
}, 30_000);

test('random classic games agree with chess.js move by move', () => {
  let x = 7; const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647;
  for (let g = 0; g < 12; g++) {
    let S = C.start(); const c = new Chess();
    for (let i = 0; i < 150; i++) {
      const list = C.legal(S); const sans = c.moves();
      expect(list.length).toBe(sans.length);
      const over = C.result(S);
      expect(!!over).toBe(c.isGameOver());
      if (over) { expect(over.why === 'mate').toBe(c.isCheckmate()); break; }
      const r = C.play(S, { k: 'move', ...list[Math.floor(rnd() * list.length)] });
      expect(sans).toContain(r.ev.text); c.move(r.ev.text); S = r.S;
    }
  }
}, 30_000);

test('each attack destroys its target, passes the turn and waits two own turns', () => {
  for (const a of ['muda', 'knives', 'donut', 'roller']) {
    let S = run(world(), `${a}:e7`);
    expect(at(S, 'e7')).toBe(0);
    expect(S.t).toBe(-1);
    for (const left of [2, 1]) { expect(S.cd[1][a]).toBe(left); S = run(S, left === 2 ? 'a7a6' : 'a6a5', left === 2 ? 'a2a3' : 'a3a4'); }
    expect(C.status(S, a, 1)).toBe('ready');
  }
  expect(C.status(run(world(undefined, { cooldown: false }), 'muda:e7', 'a7a6'), 'muda')).toBe('ready');
});

test('the king is immune, and nothing may leave your own king in check', () => {
  for (const a of ['muda', 'knives', 'donut']) expect(() => run(world(), `${a}:e8`)).toThrow();
  const S = run(world(), 'roller:e8');
  expect([at(S, 'e8'), at(S, 'd8'), at(S, 'f7'), at(S, 'c8')]).toEqual([-6, 0, 0, -3]);
  const pinned = world('4r1k1/8/8/8/4n3/8/8/4K3 w - - 0 1');
  expect(C.aims(pinned, 'knives').map(C.name)).toEqual(['e8']);
});

test('the donut punch reaches along the king\'s lines only', () => {
  expect(C.aims(world('4k3/8/8/1p5p/8/8/3n4/4K3 w - - 0 1'), 'donut').map(C.name)).toEqual(['d2', 'b5'].filter((n) => n !== 'b5'));
  expect(C.aims(world('4k3/8/8/q6p/8/8/8/4K3 w - - 0 1'), 'donut').map(C.name)).toEqual(['a5']);
});

test('stopped time: only the king walks, blows wait, and all land together', () => {
  let S = run(world('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1'), 'stop', 'knives:d8', 'muda:a8');
  expect([at(S, 'd8'), at(S, 'a8'), S.t]).toEqual([-5, -4, 1]);
  expect(() => run(S, 'a2a3')).toThrow();
  expect(() => run(S, 'knives:c8')).toThrow();
  S = run(S, 'e1e2', 'e2e3', 'e3f4', 'f4g5');
  expect(S.stop!.steps).toBe(4);
  expect(() => run(S, 'g5g6')).toThrow(); // guarded by the pawns
  S = run(S, 'go');
  expect([at(S, 'd8'), at(S, 'a8'), at(S, 'g5'), S.t]).toEqual([0, 0, 6, -1]);
  expect([S.cd[1].stop, S.cd[1].knives, S.cd[1].donut]).toEqual([2, 2, 0]);
});

test('stopped time with nothing done keeps the turn but uses the ability', () => {
  const S = run(world(), 'stop', 'go');
  expect(S.t).toBe(1);
  expect(C.status(S, 'stop')).toBe('used');
  expect(run(S, 'e2e4').cd[1].stop).toBe(2);
});

test('a ready attack saves a mated king; on cooldown it is mate', () => {
  const mate = '4k3/8/8/8/8/8/5PPP/r5K1 w - - 0 1';
  expect(C.result(C.start({ fen: mate }))).toEqual({ win: -1, why: 'mate' });
  const S = world(mate);
  expect(C.result(S)).toBeNull();
  expect(C.onlyAbility(S)).toBe(true);
  expect(C.result(run(S, 'knives:a1'))).toBeNull();
});

test('the computer plays legally on every level, with and without a stand', () => {
  for (const level of ['easy', 'normal', 'medium', 'hard']) for (const cooldown of [true, false]) {
    let S = C.start({ white: 'world', black: 'world', cooldown });
    for (let i = 0; i < 14 && !C.result(S); i++) {
      const acts = C.think(S, level, 60); expect(acts.length).toBeGreaterThan(0);
      const t = S.t; S = run(S, ...acts); expect(S.t).toBe(-t);
    }
  }
  expect(C.think(C.start({ fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1' }), 'hard', 300)[0]).toMatchObject({ from: sq('a1'), to: sq('a8') });
}, 60_000);

test('the review compares plain moves with plain moves and mentions a stronger ability', () => {
  const S = world(); const plain = C.judge(S, true, 2, 200); const any = C.judge(S, false, 2, 200);
  expect(plain.acts[0].k).toBe('move');
  expect(plain.power.v).toBeGreaterThan(plain.v + 300);
  expect(any.acts[0].k).not.toBe('move');
  const mate = C.start({ fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1' });
  expect(C.judge(mate, true, 3, 300)).toMatchObject({ text: 'Ra8#', v: C.MATE });
  expect(C.gauge(C.start({ fen: '4k3/8/8/8/8/8/8/Q3K3 b - - 0 1' }), 2, 200)).toBeGreaterThan(700);
});

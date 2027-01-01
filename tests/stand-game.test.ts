import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Chess } from 'chess.js';

// The stand game is one self-contained page; its engine is the script with id "engine".
const html = readFileSync('public/stand/index.html', 'utf8');
const source = /<script id="engine">([\s\S]*?)<\/script>/.exec(html)![1];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const C: any = new Function(`${source}; return Core;`)();
const sq = C.square;
type State = { b: number[]; t: number; used: string[]; stop: { steps: number } | null; cd: Record<number, Record<string, number>>; vision?: any; fate?: any; mist?: any; seen?: any; evo?: any; traps?: any; ice?: any };
const world = (fen?: string, more = {}) => C.start({ white: 'world', fen, ...more });
const star = (fen?: string, more = {}) => C.start({ white: 'star', fen, ...more });
const names = (l: number[]) => l.map(C.name).sort();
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

test('an attack keeps the turn, works once a turn and waits two own turns', () => {
  for (const a of ['muda', 'knives', 'donut', 'roller']) {
    let S = run(world(), `${a}:e7`);
    expect([at(S, 'e7'), S.t, C.status(S, a)]).toEqual([0, 1, 'used']);
    S = run(S, 'h2h3');
    expect(S.t).toBe(-1);
    for (const left of [2, 1]) { expect(S.cd[1][a]).toBe(left); S = run(S, left === 2 ? 'a7a6' : 'a6a5', left === 2 ? 'a2a3' : 'a3a4'); }
    expect(C.status(S, a, 1)).toBe('ready');
  }
  const free = run(world(undefined, { cooldown: false }), 'muda:e7');
  expect(C.status(free, 'muda')).toBe('used');
  expect(C.status(run(free, 'a2a3', 'a7a6'), 'muda')).toBe('ready');
});

test('every ability of a stand can be used in one turn, and the move still follows', () => {
  let S = run(world(), 'muda:a7', 'knives:b7', 'donut:e7', 'roller:g7');
  expect(S.t).toBe(1);
  S = run(S, 'e2e4');
  expect([S.t, at(S, 'e4'), at(S, 'g8'), at(S, 'a7')]).toEqual([-1, 1, 0, 0]);
});

test('the king is immune, and a blow may not leave your own king mated', () => {
  for (const a of ['muda', 'knives', 'donut']) expect(() => run(world(), `${a}:e8`)).toThrow();
  const S = run(world(), 'roller:e8');
  expect([at(S, 'e8'), at(S, 'd8'), at(S, 'f7'), at(S, 'c8')]).toEqual([-6, 0, 0, -3]);
  // Taking the knight opens the file, but the king can still step aside.
  expect(names(C.aims(world('4r1k1/8/8/8/4n3/8/8/4K3 w - - 0 1'), 'knives'))).toEqual(['e4', 'e8']);
  // Whatever may be aimed at, a way out always remains.
  const shut = star('4r1k1/8/8/8/8/4n3/r7/3RKB2 w - - 0 1'); shut.b[sq('f2')] = 1; shut.used = ['ora', 'bullet'];
  shut.b[sq('g2')] = -2; shut.b[sq('f1')] = 2;
  expect(names(C.aims(shut, 'finger')).every((n) => C.escape(run({ ...shut, used: [...shut.used] } as State, `finger:${n}`)) !== null)).toBe(true);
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
  expect([at(S, 'd8'), at(S, 'a8'), at(S, 'g5'), S.t]).toEqual([0, 0, 6, 1]);
  S = run(S, 'a2a3');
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
  const saved = run(S, 'knives:a1');
  expect(C.result(saved)).toBeNull();
  expect(C.legal(saved).length).toBeGreaterThan(0);
  S.cd[1] = { stop: 0, muda: 1, knives: 1, donut: 1, roller: 1 };
  expect(C.result(S)).toEqual({ win: -1, why: 'mate' });
});

test('the computer plays legally on every level, with and without a stand', () => {
  for (const level of ['easy', 'normal', 'medium', 'hard']) for (const cooldown of [true, false]) {
    let S = C.start({ white: 'world', black: level === 'normal' ? 'world' : 'star', cooldown });
    for (let i = 0; i < 14 && !C.result(S); i++) {
      const acts = C.think(S, level, 60); expect(acts.length).toBeGreaterThan(0);
      const t = S.t; S = run(S, ...acts); if (!C.result(S)) expect(S.t).toBe(-t);
    }
  }
  expect(C.think(C.start({ fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1' }), 'hard', 300)[0]).toMatchObject({ from: sq('a1'), to: sq('a8') });
}, 60_000);

test('Star Platinum: ORA reaches 5 squares, the finger passes own pieces, the bullet takes two', () => {
  const far = star('4k3/8/8/8/p7/8/8/4K2r w - - 0 1');
  expect(names(C.aims(far, 'ora'))).toEqual(['a4', 'h1']);
  expect(C.aims(star(), 'ora')).toEqual([]);
  expect(names(C.aims(star(), 'finger'))).toEqual(['e7']);
  expect(at(run(star(), 'finger:e7'), 'e2')).toBe(1);
  expect(C.aims(star(), 'bullet')).toEqual([]); // stopped by the own pawns
  const line = star('4k3/4q3/8/4r3/8/4n3/8/4K3 w - - 0 1');
  expect(names(C.aims(line, 'bullet'))).toEqual(['e3', 'e5']);
  for (const n of ['e3', 'e5']) { const S = run(line, `bullet:${n}`); expect([at(S, 'e3'), at(S, 'e5'), at(S, 'e7'), S.t]).toEqual([0, 0, -5, 1]); }
  expect(at(run(star('8/4r3/4k3/8/4n3/8/8/4K3 w - - 0 1'), 'bullet:e4'), 'e7')).toBe(-4); // the king stops it
});

test('Star Platinum: a bullet fired in stopped time keeps its targets', () => {
  let S = run(star('4k3/4p3/8/4r3/8/8/4n3/4K3 w - - 0 1'), 'stop', 'bullet:e5', 'e1e2', 'go');
  expect([at(S, 'e2'), at(S, 'e5'), at(S, 'e7'), S.t]).toEqual([6, 0, -1, 1]);
  S = run(S, 'finger:e7', 'e2e3');
  expect([S.t, at(S, 'e7')]).toEqual([-1, 0]);
});

test('super reflexes carry a checked king to a safe square, then rest', () => {
  const S = C.start({ black: 'star', fen: '4k3/pppp1ppp/8/8/8/8/8/R2QK3 w - - 0 1' });
  const r = C.play(S, { k: 'move', from: sq('d1'), to: sq('e2'), p: 0 });
  expect(r.ev.dodge).toMatchObject({ t: -1, from: sq('e8') });
  expect(r.ev.text).toMatch(/^Qe2\+ ⤳K/);
  expect([C.inCheck(r.S), r.S.t, r.S.cd[-1].dodge, C.status(r.S, 'dodge')]).toEqual([false, -1, 2, 'cooldown']);
  const mate = C.play(C.start({ black: 'star', fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1' }), { k: 'move', from: 0, to: sq('a8'), p: 0 });
  expect(mate.ev.dodge).toBeNull();
  expect(C.result(mate.S)).toBeNull(); // the finger still reaches the rook
});

test('two charged time stops collide; the one who began may try again next turn', () => {
  const S = C.start({ white: 'star', black: 'world' });
  const r = C.play(S, { k: 'stop' });
  expect([r.ev.clash, r.ev.text, r.S.stop, r.S.t]).toEqual([true, 'STAR vs WORLD!', null, 1]);
  expect(() => run(r.S, 'stop')).toThrow();
  const N = run(r.S, 'a2a3');
  expect([N.cd[1].stop, N.cd[-1].stop]).toEqual([0, 2]);
  expect(() => run(N, 'stop')).toThrow();
  const M = run(N, 'a7a6', 'stop');
  expect(M.stop).not.toBeNull();
  // Now the other side has its turn: White's stop is resting when Black's is charged again.
  const B = run(M, 'go', 'b2b3', 'b7b6', 'c2c3');
  expect(run(B, 'stop').stop).not.toBeNull();
  expect(run(C.start({ white: 'star', black: 'world', cooldown: false }), 'stop').stop).not.toBeNull();
});

const dirty = (fen?: string, more = {}) => C.start({ white: 'd4c', fen, ...more });
const flag = (from: string, to: string) => ({ k: 'hit', a: 'flag', from: sq(from), to: sq(to) });
const backRank = '4k3/8/8/8/8/8/5PPP/r5K1 w - - 0 1';

test('D4C: the flag carries the king or a piece, or makes them change places', () => {
  expect(at(run(dirty(), flag('e1', 'c4')), 'c4')).toBe(6);
  const S = run(dirty(), flag('d1', 'd8'));
  expect([at(S, 'd8'), at(S, 'd1'), S.t, C.status(S, 'flag')]).toEqual([5, 0, 1, 'used']);
  const T = run(dirty(), flag('h1', 'e1'));
  expect([at(T, 'h1'), at(T, 'e1')]).toEqual([6, 4]);
  for (const [a, b] of [['e1', 'c6'], ['e1', 'e7'], ['d1', 'e8'], ['a2', 'b8'], ['d1', 'a1'], ['a2', 'h1']]) expect(() => run(dirty(), flag(a, b))).toThrow();
  expect(run(S, 'e2e4').cd[1].flag).toBe(2);
});

test('D4C: a collapse destroys any piece but the kings', () => {
  expect(at(run(dirty(), 'collapse:d8'), 'd8')).toBe(0);
  expect(at(run(dirty(), 'collapse:a1'), 'a1')).toBe(0);
  expect(() => run(dirty(), 'collapse:e8')).toThrow();
  expect(() => run(dirty(), 'collapse:e1')).toThrow();
});

test('D4C: Love Train needs a check, turns it away, and works three times a game', () => {
  const train = { k: 'hit', a: 'train', r: 0.5 };
  expect(C.status(dirty(), 'train')).toBe('wait');
  expect(() => run(dirty(), train)).toThrow();
  const S = dirty('rnb1kbnr/pppp1ppp/8/8/7q/8/PPPPP1PP/RNBQKBNR w KQkq - 0 1');
  for (let r = 0; r < 1; r += 0.07) {
    const N = C.play(S, { ...train, r });
    expect(N.ev.moves).toMatchObject([{ from: sq('h4'), p: -5 }]);
    expect([C.inCheck(N.S), N.S.t, N.S.left[1].train, N.S.b.filter((p: number) => p < 0).length]).toEqual([false, 1, 2, 14]);
  }
  expect(C.play(S, train).S.b).toEqual(C.play(S, train).S.b); // undo and the review replay the same ray
  const two = C.play(dirty('4k3/8/8/8/1b6/8/8/K3r2r w - - 0 1'), train); // whatever stood behind is turned away too
  expect(C.inCheck(two.S)).toBe(false);
  const spent = { ...S, left: { ...C.start({ white: 'd4c' }).left, 1: { train: 0, swap: 1 } } };
  expect(C.status(spent, 'train')).toBe('spent');
});

test('D4C: only a mate brings the alternate king, once a game', () => {
  const S = dirty(backRank);
  expect([C.mated(S), C.result(S), C.status(S, 'swap')]).toEqual([true, null, 'ready']);
  const r = C.play(S, { k: 'hit', a: 'swap' });
  expect([C.inCheck(r.S), C.status(r.S, 'swap'), r.S.t]).toEqual([false, 'spent', 1]);
  expect(C.legal(r.S).length).toBeGreaterThan(0);
  expect(C.status(dirty(), 'swap')).toBe('wait');
  S.cd[1] = { flag: 1, collapse: 1, train: 1, swap: 0 };
  expect(C.result(S)).toBeNull();
  expect(C.think(S, 'easy')[0]).toMatchObject({ a: 'swap' });
  expect(C.result({ ...S, left: { 1: { train: 3, swap: 0 }, '-1': {} } })).toEqual({ win: -1, why: 'mate' });
});

const clones = (...names: string[]) => ({ k: 'hit', a: 'clones', list: names.map(sq) });

test('D4C: three ghostly copies appear, and the turn goes on', () => {
  const r = C.play(dirty(), clones('d1', 'b1', 'a2'));
  expect(r.ev.made.map((m: any) => m.p)).toEqual([5, 2, 1]);
  expect([Object.keys(r.S.g).length, r.S.b.filter((p: number) => p > 0).length, r.S.t, C.status(r.S, 'clones')]).toEqual([3, 19, 1, 'used']);
  expect(run(r.S, 'e2e4').cd[1].clones).toBe(2);
  expect(C.play(dirty(), clones('d1', 'd1', 'd1')).ev.made).toHaveLength(3);
  for (const l of [['e1', 'd1', 'd1'], ['d1', 'd1'], ['d8', 'd1', 'd1'], ['e4', 'd1', 'd1'], ['d1', 'd1', 'd1', 'd1']]) expect(() => run(dirty(), clones(...l))).toThrow();
  const again = { ...r.S, used: [], cd: { 1: {}, '-1': {} } };
  expect(C.real(again, r.ev.made[0].sq)).toBe(false); // a ghost is not copied again
});

test('D4C: each ghost vanishes after five moves of its own', () => {
  let S = dirty('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', { cooldown: false });
  const { S: N, ev } = C.play(S, clones('a1', 'a1', 'a1')); S = N;
  const other = ev.made[1].sq; let at0 = ev.made[0].sq;
  for (let i = 0; i < 5; i++) {
    const m = C.legal(S).find((x: any) => x.from === at0 && !S.b[x.to] && Math.abs(x.to - x.from) < 8 && !C.inCheck(C.play(S, { k: 'move', ...x }).S)) ?? C.legal(S).find((x: any) => x.from === at0);
    const r = C.play(S, { k: 'move', ...m }); S = r.S; at0 = m.to;
    expect(S.g[at0]?.n).toBe(i < 4 ? 4 - i : undefined);
    expect(Boolean(r.ev.faded)).toBe(i === 4);
    expect(S.b[at0]).toBe(i < 4 ? 4 : 0);
    if (i < 4) { const e = C.legal(S).find((x: any) => !N.g[x.to] && x.to !== at0); S = C.play(S, { k: 'move', ...e }).S; }
  }
  expect([S.g[other]?.n, S.b[other]]).toEqual([5, 4]);
});

test('D4C: a ghost may not leave the king in check by vanishing, and a captured ghost is forgotten', () => {
  const S = dirty('4r2k/8/8/8/8/8/8/K7 w - - 0 1');
  S.b[sq('b1')] = 4; S.g = { [sq('b1')]: { c: 1, n: 1 } };
  S.b[sq('h1')] = -4; S.b[sq('e8')] = 0; // the last move of a pinned ghost would open the rank
  expect(C.legal(S).some((m: any) => m.from === sq('b1') && m.to === sq('c1'))).toBe(false);
  S.g[sq('b1')].n = 2;
  expect(C.legal(S).some((m: any) => m.from === sq('b1') && m.to === sq('c1'))).toBe(true);
  S.t = -1;
  expect(C.play(S, { k: 'move', from: sq('h1'), to: sq('b1') }).S.g).toEqual({});
});

test('the computer plays D4C legally on every level', () => {
  for (const level of ['easy', 'normal', 'medium', 'hard']) for (const black of ['world', 'star', 'd4c']) {
    let S = dirty(undefined, { black, cooldown: level !== 'normal' });
    for (let i = 0; i < 16 && !C.result(S); i++) { const t = S.t; S = run(S, ...C.think(S, level, 60)); if (!C.result(S)) expect(S.t).toBe(-t); }
  }
}, 60_000);

const crimson = (fen?: string, more = {}) => C.start({ white: 'kc', fen, ...more });
const walk = (from: string, to: string) => ({ k: 'move', from: sq(from), to: sq(to) });
const erase = { k: 'hit', a: 'erase' }, epitaph = { k: 'hit', a: 'epitaph' }, go = { k: 'go' };

test('King Crimson: in erased time the king walks as often as it likes, through anything, and takes nothing', () => {
  let S = run(crimson(), erase);
  expect(C.STANDS.kc.ms).toBe(10000);
  expect(C.legal(S).every((m: any) => m.from === sq('e1') && !S.b[m.to])).toBe(true);
  expect(() => run(S, walk('e1', 'e7'))).toThrow(); // occupied, and too far
  for (const a of ['pierce', 'mist', 'epitaph']) expect(C.status(S, a)).toBe('erased');
  S = run(S, walk('e1', 'e6'), walk('e6', 'a6'), walk('a6', 'a4'), walk('a4', 'e4'), walk('e4', 'd5'));
  expect([S.t, S.b.filter(Boolean).length]).toEqual([1, 32]);
  expect(() => run(S, walk('d5', 'e7'))).toThrow();
  S = run(S, go);
  expect([at(S, 'd5'), S.t, C.status(S, 'erase'), C.status(S, 'pierce')]).toEqual([6, 1, 'used', 'ready']);
});

test('King Crimson: the king is out of reach until the enemy has answered, and never stands next to the other king', () => {
  let S = crimson('r3k3/8/8/8/8/8/7P/4K3 w - - 0 1');
  const E = run(S, erase);
  expect(C.legal(E).length).toBeGreaterThan(0);
  S = run(E, walk('e1', 'a5'), go);
  expect(C.inCheck(S)).toBe(false);
  S = run(S, 'h2h3'); // it may stay under attack
  expect([S.veil, C.inCheck(S, 1)]).toEqual([1, false]);
  expect(C.legal(S).some((m: any) => m.to === sq('a5'))).toBe(false);
  S = run(S, 'e8f8');
  expect([S.veil, C.inCheck(S), S.cd[1].erase]).toEqual([0, true, 2]);
  const N = run(crimson('4k3/8/8/8/8/8/8/4K3 w - - 0 1'), erase, walk('e1', 'e6'));
  expect(C.legal(N).some((m: any) => m.to === sq('f7'))).toBe(false);
  expect(C.result(crimson(backRank))).toBeNull(); // erased time leads out of a mate
});

test('King Crimson: the hand reaches two squares, through other pieces, and the king stays', () => {
  const S = crimson('4k3/8/8/2q5/4q3/3p4/3K4/8 w - - 0 1');
  expect(C.aims(S, 'pierce').map(C.name).sort()).toEqual(['d3', 'e4']);
  const N = run(S, 'pierce:e4');
  expect([at(N, 'e4'), at(N, 'd2'), N.t]).toEqual([0, 6, 1]);
  expect(C.aims(crimson('8/8/8/8/4k3/8/4K3/8 w - - 0 1'), 'pierce')).toEqual([]);
});

test('King Crimson: Epitaph takes both turns back and keeps the answer', () => {
  const S0 = run(crimson(undefined, { black: 'world' }), epitaph);
  let S = run(S0, 'e2e4', 'muda:e4', 'e7e5');
  expect(S.vision.done).toBe(true);
  const r = C.play(S, { k: 'rewind' }); S = r.S;
  expect([S.b, S.t, S.cd, S.seen]).toEqual([S0.b, 1, S0.cd, S0.seen]);
  expect(S.fate.reply.map((a: any) => a.k)).toEqual(['hit', 'move']);
  expect([C.status(S, 'epitaph'), C.status(S, 'pierce')]).toEqual(['used', 'noTarget']);
  expect(() => C.play(S, { k: 'rewind' })).toThrow();
  expect(C.think(run(S, 'e2e4'), 'easy')).toEqual(S.fate.reply); // the same move, the same answer
  S = run(S, 'd2d4');
  expect([S.cd[1].epitaph, run(S, 'e7e5').fate]).toEqual([2, null]);
});

test('King Crimson: the mist hides nine squares for one enemy turn, and the computer does not look through it', () => {
  const S = run(crimson('4k3/8/8/3q4/8/8/3Q4/4K3 w - - 0 1'), 'mist:d2');
  expect([C.fogged(S, sq('d2'), -1), C.fogged(S, sq('d2'), 1), C.fogged(S, sq('a8'), -1)]).toEqual([true, false, false]);
  const N = run(S, 'e1f1');
  for (const level of ['easy', 'normal', 'medium']) expect(run(N, ...C.think(N, level, 60)).mist).toBeNull();
});

test('the computer plays King Crimson legally on every level', () => {
  for (const level of ['easy', 'normal', 'medium', 'hard']) for (const black of ['world', 'd4c', 'kc']) {
    let S = crimson(undefined, { black, cooldown: level !== 'normal' });
    for (let i = 0; i < 16 && !C.result(S); i++) { const t = S.t; S = run(S, ...C.think(S, level, 60)); if (S.vision?.done) S = C.play(S, { k: 'rewind' }).S; else if (!C.result(S)) expect(S.t).toBe(-t); }
  }
}, 60_000);

const tusk = (fen?: string, grown = false, more = {}) => { const S = C.start({ white: 'tusk', fen, ...more }); if (grown) Object.assign(S.evo[1], { took: 3, check: true, knight: true }); return S; };

test('Tusk: every act opens by its own condition, and abilities do not count as captures', () => {
  const locked = (S: State) => C.STANDS.tusk.abilities.filter((a: string) => C.status(S, a, 1) === 'locked').join();
  let S = tusk('4k3/8/8/p3p1n1/1P5b/2r5/8/2B1K3 w - - 0 1');
  expect([C.stage(S, 1), locked(S)]).toEqual([1, 'hole,worm,spin,barrage']);
  S = run(S, 'e1d2'); // out of check by the king itself
  expect([C.stage(S, 1), locked(S)]).toEqual([3, 'hole,spin,barrage']);
  const r = C.play(tusk('4k3/8/8/8/8/8/5N2/r3K3 w - - 0 1'), { k: 'move', from: sq('f2'), to: sq('d1') });
  expect([C.stage(r.S, 1), r.ev.grown]).toEqual([4, { act: 4, open: ['worm', 'spin', 'barrage'] }]);
  const N = run(tusk('4k3/8/8/4p3/8/8/8/4K3 w - - 0 1'), 'nail:e5');
  expect([at(N, 'e5'), at(N, 'e1'), N.evo[1].took, N.t]).toEqual([0, 6, 0, 1]);
  S = tusk('4k3/8/p7/1p6/2p5/3P4/8/4K3 w - - 0 1');
  for (const m of ['d3c4', 'e8e7', 'c4b5', 'e7e8', 'b5a6']) S = run(S, m);
  expect([C.stage(S, 1), S.evo[1].took]).toEqual([2, 3]);
  expect(() => run(tusk('4k3/8/8/8/8/8/8/4K3 w - - 0 1'), 'hole:e4')).toThrow();
});

test('Tusk: a hole swallows whoever stops on it within two turns, but not who passes or a king', () => {
  const S = run(tusk('k7/3q4/8/8/8/8/8/4K3 w - - 0 1', true), 'hole:e6', 'e1f1');
  const r = C.play(S, { k: 'move', from: sq('d7'), to: sq('e6') });
  expect([at(r.S, 'e6'), r.ev.fell.length, r.S.traps.length]).toEqual([0, 1, 0]);
  expect(at(run(S, 'd7g4'), 'g4')).toBe(-5); // flies over e6 and lands safely
  const late = run(S, 'd7d8', 'f1g1', 'd8c8', 'g1f1');
  expect([late.traps, at(run(late, 'c8e6'), 'e6')]).toEqual([[], -5]);
  const K = run(tusk('8/4k3/8/8/8/8/8/4K3 w - - 0 1', true), 'hole:e6', 'e1f1', 'e7e6');
  expect(at(K, 'e6')).toBe(-6);
  expect(C.holes(tusk('4k3/8/8/4p3/8/8/8/4K3 w - - 0 1', true)).includes(sq('e5'))).toBe(false);
});

test('Tusk: the wormhole carries a piece or the king anywhere, never onto a king or into check', () => {
  const S = tusk('4k3/8/8/3q4/8/8/8/R3K3 w - - 0 1', true);
  expect(C.wormTo(S, sq('a1'))).toContain(sq('d5'));
  expect(C.wormTo(S, sq('a1'))).not.toContain(sq('e8'));
  expect(C.wormTo(S, sq('e1'))).not.toContain(sq('d1'));
  const N = C.play(S, { k: 'hit', a: 'worm', from: sq('a1'), to: sq('d5') }).S;
  expect([at(N, 'd5'), at(N, 'a1'), N.t]).toEqual([4, 0, 1]);
});

test('Tusk: the golden spin goes through everything and freezes the strongest neighbour for three turns', () => {
  const S = tusk('4k3/8/3qr3/4p3/8/8/3P4/4K3 w - - 0 1', true);
  const r = C.play(S, { k: 'hit', a: 'spin', sq: sq('e6') }); let N = r.S;
  expect([at(N, 'e6'), at(N, 'e5'), C.name(r.ev.froze.sq)]).toEqual([0, -1, 'd6']);
  for (const [w, b] of [['e1f1', 'e8f8'], ['f1e1', 'f8e8'], ['e1f1', 'e8f8']]) { N = run(N, w); expect(C.legal(N).some((m: any) => m.from === sq('d6'))).toBe(false); N = run(N, b); }
  expect(C.legal(run(N, 'f1e1')).some((m: any) => m.from === sq('d6'))).toBe(true);
  expect(C.aims(S, 'spin')).not.toContain(sq('e8'));
});

test('Tusk: Ora Ora takes a protected neighbour, and cooldown holds for two turns', () => {
  const S = run(tusk('4k3/8/8/8/8/3p4/4r3/4K3 w - - 0 1', true), 'barrage:e2');
  expect([at(S, 'e2'), at(S, 'e1')]).toEqual([0, 6]);
  expect(run(S, 'e1f1').cd[1].barrage).toBe(2);
});

test('the computer plays Tusk legally on every level, and does not see the holes', () => {
  for (const level of ['easy', 'normal', 'medium', 'hard']) for (const black of ['world', 'd4c', 'kc', 'tusk']) {
    let S = tusk(undefined, level !== 'easy', { black, cooldown: level !== 'normal' });
    for (let i = 0; i < 14 && !C.result(S); i++) { const t = S.t; S = run(S, ...C.think(S, level, 50)); if (S.vision?.done) S = C.play(S, { k: 'rewind' }).S; else if (!C.result(S)) expect(S.t).toBe(-t); }
  }
  const S = run(tusk('4k3/8/8/3p4/8/8/3P4/4K3 w - - 0 1', true), 'hole:e4', 'e1f1');
  expect(C.think(S, 'medium', 50, () => 0.5)).toEqual(C.think({ ...S, traps: [] }, 'medium', 50, () => 0.5));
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

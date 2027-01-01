import { Chess } from 'chess.js';
import { expect, test } from 'vitest';
import {
  attackers, copySquares, erasable, playToken, readBoard, readStandPgn, replayStand, rescues, rollLoveTrain,
  standOutcome, startState, statusOf, strikeSquares, teleports, turnOfFen, valentinePawns, writeStandPgn, type StandState,
} from '../supabase/functions/game/stand.ts';

const at = (fen: string) => startState(fen);
const run = (s: StandState, ...tokens: string[]) => replayStand(tokens, s).state;
const board = (s: StandState) => s.fen.split(' ')[0];
const rng = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

test('Between Worlds: moves a piece, spends the turn, waits four own turns', () => {
  let s = run(startState(), 'BW:a1a4');
  expect(s.fen).toBe('rnbqkbnr/pppppppp/8/8/R7/8/PPPPPPPP/1NBQKBNR b Kkq - 1 1');
  expect(s.sides.w.cd.bw).toBe(4);
  s = run(s, 'Nf6', 'Nc3', 'Ng8');
  expect(s.sides.w.cd.bw).toBe(3);
  expect(() => playToken(s, 'BW:h1h4')).toThrow();
  s = run(startState(), 'BW:a1a4', 'Nf6', 'Nc3', 'Ng8', 'Nb1', 'Nf6', 'Nc3', 'Ng8', 'Nb1', 'Nf6');
  expect(statusOf(s, 'bw')).toBe('ready');
});

test('Between Worlds: limits, promotion, check, pins and castling', () => {
  const s = at('4k3/P7/8/8/8/8/4r3/4K2R w K - 0 1'); // in check from e2
  expect(() => playToken(s, 'BW:h1a1')).toThrow();
  expect(teleports(s, 'e1')).not.toContain('e3');
  expect(run(s, 'BW:e1a1').fen).toContain(' b - ');
  const p = at('4k3/8/8/P7/8/8/8/4K3 w - - 0 1');
  expect(() => playToken(p, 'BW:a5a8')).toThrow();
  expect(() => playToken(p, 'BW:a5a1')).toThrow();
  expect(board(run(p, 'BW:a5a8=Q'))).toBe('Q3k3/8/8/8/8/8/8/4K3');
  expect(teleports(at('4r1k1/8/8/8/8/8/4R3/4K3 w - - 0 1'), 'e2')).toEqual(['e7', 'e6', 'e5', 'e4', 'e3']);
  const spent = startState();
  spent.sides.w.used.bw = 5;
  expect(statusOf(spent, 'bw')).toBe('spent');
  // Two attackers: a teleport must stop both.
  expect(teleports(at('4k3/8/8/8/8/3n4/8/R3K2q w - - 0 1'), 'a1')).toEqual([]);
});

test('Parallel Self: the copy plays three turns, then vanishes', () => {
  let s = run(at('4k3/pppppppp/8/8/8/8/8/R3K3 w - - 0 1'), 'PS:a1h4', 'a6', 'Rh5', 'a5', 'Rh4', 'a4', 'Rh3');
  expect(board(s)).toBe('4k3/1ppppppp/8/8/p7/8/8/R3K3');
  expect(s.copies).toEqual([]);
  s = at('3qk3/8/8/8/8/8/8/3QK3 w - - 0 1');
  expect(copySquares(s, 'e1')).toEqual([]);
  s = run(s, 'PS:d1a4');
  expect(copySquares({ ...s, fen: s.fen.replace(' b ', ' w ') }, 'd1')).toEqual([]);
  expect(copySquares(at('4k3/8/8/8/8/8/P7/4K3 w - - 0 1'), 'a2').some((x) => /[18]/.test(x))).toBe(false);
});

test('Parallel Self: a captured copy is gone; one shielding its king stays', () => {
  const s = run(at('4k3/8/8/8/8/8/1r6/R3K3 w - - 0 1'), 'PS:a1a2', 'Rxa2');
  expect(s.copies).toEqual([]);
  const shield = run(at('k3r3/7p/8/8/8/8/8/1R2K3 w - - 0 1'), 'PS:b1e4', 'h6', 'Rb2', 'h5', 'Rb3', 'h4', 'Rb4');
  expect(shield.copies).toMatchObject([{ square: 'e4', left: 0 }]);
  expect(run(shield, 'Ka7', 'Kd1').copies).toEqual([]);
});

test('Double Existence: never a king, a queen once, never opens a check', () => {
  const s = at('3qk3/8/8/8/8/8/8/3QK3 w - - 0 1');
  expect(erasable(s)).toEqual(['d8']);
  const after = run(s, 'DE:d8');
  expect(after.sides.w.queenErased).toBe(true);
  expect(erasable(at('4r1k1/8/8/8/4n3/8/8/4K3 w - - 0 1'))).toEqual(['e8']);
});

test('The New Valentine: only against mate, keeps the turn, once per game', () => {
  let s = run(startState(), 'f3', 'e5', 'g4', 'Qh4#');
  expect(standOutcome(s)).toBe('rescue');
  expect(statusOf(s, 'bw')).toBe('mated');
  expect(() => playToken(s, 'BW:a1a4')).toThrow();
  expect(valentinePawns(s)).toContain('a2');
  s = run(s, 'NV:a2');
  expect(turnOfFen(s.fen)).toBe('w');
  expect(s.fen).toBe('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/KPPPP2P/RNBQ1BNR w kq - 0 3');
  expect(statusOf(s, 'nv')).toBe('spent');
  const lost = at('4k3/8/8/8/8/8/r7/1r2K3 w - - 0 1');
  lost.sides.w.used.lt = 3;
  expect(standOutcome(lost)).toEqual({ result: '0-1', reason: 'checkmate' });
});

test('Love Train: throws the checker away, strikes, fails against double check', () => {
  const s = at('4k3/4r3/8/8/8/8/P7/4K3 w - - 0 1');
  const random = rng(3);
  for (let i = 0; i < 50; i++) {
    const next = run(s, rollLoveTrain(s, random)!);
    expect(board(next)).toBe('4k3/8/8/8/8/8/P7/4K3'); // the only target is the rook itself
    expect(next.sides.w.cd.lt).toBe(3);
  }
  expect(rollLoveTrain(at('4k3/4r3/8/8/8/3n4/8/4K3 w - - 0 1'))).toBeNull();
  expect(statusOf(startState(), 'lt')).toBe('needsCheck');
  expect(() => playToken(s, 'LT:e7a7')).toThrow(); // the ray may not be skipped
});

test('random games: positions stay legal, games end, and replay and text agree', () => {
  const reasons = new Set<string>();
  for (let seed = 1; seed <= 12; seed++) {
    const random = rng(seed);
    const pick = <T>(l: T[]) => l[Math.floor(random() * l.length)];
    let s = startState();
    const tokens: string[] = [];
    for (;;) {
      const me = turnOfFen(s.fen);
      const over = standOutcome(s);
      if (over && over !== 'rescue') { reasons.add(over.reason); break; }
      const options: string[] = [];
      if (over === 'rescue') expect(rescues(s).length).toBeGreaterThan(0);
      else options.push(pick(new Chess(s.fen, { skipValidation: true }).moves()));
      if (over || random() < 0.4) {
        if (statusOf(s, 'lt') === 'ready') options.push(rollLoveTrain(s, random)!);
        if (statusOf(s, 'nv') === 'ready') options.push(`NV:${pick(valentinePawns(s))}`);
        if (statusOf(s, 'de') === 'ready') options.push(`DE:${pick(erasable(s))}`);
        for (const [a, f] of [['bw', teleports], ['ps', copySquares]] as const) {
          if (statusOf(s, a) !== 'ready') continue;
          const squares = readBoard(s.fen).map((_, i) => 'abcdefgh'[i % 8] + (8 - (i >> 3)));
          const from = pick(squares.filter((q) => f(s, q).length));
          const to = pick(f(s, from));
          const pawn = readBoard(s.fen)[squares.indexOf(from)]!.toLowerCase() === 'p';
          options.push(`${a.toUpperCase()}:${from}${to}${pawn && /[18]/.test(to) ? '=Q' : ''}`);
        }
      }
      const { state, ply } = playToken(s, pick(options));
      tokens.push(ply.token);
      s = state;
      const chess = new Chess(s.fen, { skipValidation: true });
      const b = readBoard(s.fen);
      expect([b.filter((p) => p === 'K').length, b.filter((p) => p === 'k').length]).toEqual([1, 1]);
      const enemy = me === 'w' ? 'b' : 'w';
      expect(attackers(b, b.indexOf(me === 'w' ? 'K' : 'k'), enemy)).toEqual([]);
      for (const c of s.copies) expect(b['abcdefgh'.indexOf(c.square[0]) + (8 - Number(c.square[1])) * 8]).toBeTruthy();
      expect(attackers(b, 27, 'w').length > 0).toBe(chess.isAttacked('d5', 'w'));
      expect(b.some((p, i) => p?.toLowerCase() === 'p' && (i < 8 || i > 55))).toBe(false);
      expect(tokens.length).toBeLessThan(3000);
    }
    expect(replayStand(tokens).state).toEqual(s);
    expect(readStandPgn(writeStandPgn(tokens, { White: 'A "x"', Result: '*' }))).toMatchObject({ tokens, headers: { White: 'A "x"' } });
  }
  expect(reasons.size).toBeGreaterThan(1);
}, 40_000);

test('a side without a stand has no abilities, and mate against it is final', () => {
  const s = startState(undefined, { w: null, b: 'd4c' });
  expect(statusOf(s, 'bw')).toBe('noStand');
  expect(() => playToken(s, 'DE:d8')).toThrow();
  const tokens = ['f3', 'e5', 'g4', 'Qh4'];
  expect(standOutcome(run(s, ...tokens))).toEqual({ result: '0-1', reason: 'checkmate' });
  const pgn = writeStandPgn(tokens, {}, { w: null, b: 'd4c' });
  expect(pgn).toContain('[WhiteStand "-"]');
  expect(readStandPgn(pgn)?.setup).toEqual({ w: null, b: 'd4c' });
});

const TW = { w: 'tw', b: 'tw' } as const;
/** Past the opening turns in which The World has to wait. */
const tw = (fen?: string) => {
  const s = startState(fen, TW);
  for (const c of ['w', 'b'] as const) s.sides[c].cd = { ...startState().sides[c].cd };
  return s;
};

test('The World: a blow removes one enemy piece, spends the turn, waits two own turns', () => {
  for (const a of ['MB', 'KN'] as const) {
    let s = run(tw(), `${a}:d8`);
    expect(board(s)).toBe('rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR');
    expect(turnOfFen(s.fen)).toBe('b');
    s = run(s, 'a6', 'a3', 'a5');
    expect(() => playToken(s, `${a}:c8`)).toThrow();
    s = run(s, 'a4', 'b6');
    expect(statusOf(s, a.toLowerCase() as 'mb')).toBe('ready');
    expect(() => playToken(tw(), `${a}:e8`)).toThrow();
    expect(() => playToken(tw(), `${a}:a2`)).toThrow();
    expect(() => playToken(tw(), `${a}:e5`)).toThrow();
  }
});

test('The World: no attack reaches a king or leaves its own king in check', () => {
  for (const a of ['mb', 'kn', 'dp', 'rr'] as const) {
    const s = tw('4r1k1/8/8/8/4n3/8/8/4K3 w - - 0 1'); // the knight shields White from the rook
    for (const sq of strikeSquares(s, a)) {
      const after = run(s, `${a.toUpperCase()}:${sq}`);
      expect(board(after)).toContain('k');
      const b = readBoard(after.fen);
      expect(attackers(b, b.indexOf('K'), 'b')).toEqual([]);
    }
    if (a !== 'rr') expect(strikeSquares(s, a)).not.toContain('e4');
  }
  expect(statusOf(tw('6k1/8/8/8/8/8/8/K7 w - - 0 1'), 'mb')).toBe('noTarget');
});

test('Donut Punch: only the first piece in line with the king', () => {
  const s = tw('4k3/8/8/q7/8/n7/3P4/r3K2r w - - 0 1');
  expect(strikeSquares(tw('7k/8/8/8/8/n7/8/2n1K2P w - - 0 1'), 'dp')).toEqual(['c1']);
  expect(strikeSquares(s, 'dp')).not.toContain('a5'); // behind a pawn
});

test('Road Roller: clears enemies in 3×3; a king there survives but may not castle', () => {
  const s = run(tw(), 'RR:d7');
  expect(board(s)).toBe('rn2kbnr/pp3ppp/8/8/8/8/PPPPPPPP/RNBQKBNR');
  expect(s.fen.split(' ')[2]).toBe('KQ');
  expect(replayStand(['RR:d7'], tw()).plies[0].hits).toHaveLength(5);
  expect(() => playToken(tw(), 'RR:d4')).toThrow();
  const own = run(tw('4k3/8/8/8/3pP3/8/8/4K3 w - - 0 1'), 'RR:d4');
  expect(board(own)).toBe('4k3/8/8/8/4P3/8/8/4K3');
});

test('The World: abilities open up over the first turns, but not in the sandbox', () => {
  const s = startState(undefined, TW);
  expect(s.sides.w.cd).toMatchObject({ zw: 4, mb: 3, kn: 3, dp: 2, rr: 5 });
  expect(statusOf(run(s, 'e4', 'e5', 'Nf3', 'Nc6', 'a3', 'a6'), 'mb')).toBe('ready');
  expect(statusOf(startState(undefined, { w: 'tw', b: null, sandbox: true }), 'zw')).toBe('ready');
});

test('Time Stop: the king walks freely, attacks wait, and everything lands together', () => {
  let s = run(tw('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1'), 'ZW', 'KN:d8', 'MB:a8');
  expect(turnOfFen(s.fen)).toBe('w');
  expect(board(s)).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR');
  expect(() => playToken(s, 'KN:c8')).toThrow();
  expect(() => playToken(s, 'ZW')).toThrow();
  expect(standOutcome(s)).toBeNull();
  for (const m of ['a3', 'Nf3', 'Qe2']) expect(() => playToken(s, m)).toThrow();
  s = run(s, 'Ke2', 'Ke3', 'Kf3', 'Kg3', 'Kh3');
  expect(s.stop?.steps).toBe(5);
  const end = playToken(s, 'ZE');
  expect(end.ply.hits?.map((h) => h.square)).toEqual(['d8', 'a8']);
  expect(board(end.state)).toBe('1nb1kbnr/pppppppp/8/8/4P3/7K/PPPP1PPP/RNBQ1BNR');
  expect(end.state.fen.split(' ').slice(1).join(' ')).toBe('b k - 0 1');
  expect([end.state.sides.w.cd.zw, end.state.sides.w.cd.kn]).toEqual([4, 2]);
});

test('Time Stop: doing nothing keeps the turn; the enemy king is never taken', () => {
  const s = run(tw(), 'ZW', 'ZE');
  expect(turnOfFen(s.fen)).toBe('w');
  expect(s.fen).toBe(startState().fen);
  expect(statusOf(s, 'zw')).toBe('cooldown');
  const near = run(tw('8/8/8/3k4/8/3K4/8/8 w - - 0 1'), 'ZW');
  expect(() => playToken(near, 'Kd4')).toThrow();
});

test('Time Stop: a way out of check, but not of mate', () => {
  const s = run(tw('4r1k1/8/8/8/8/8/8/4K3 w - - 0 1'), 'ZW', 'MB:e8', 'ZE');
  expect(board(s)).toBe('6k1/8/8/8/8/8/8/4K3');
  const mate = run(tw(), 'f3', 'e5', 'g4', 'Qh4');
  expect(statusOf(mate, 'zw')).toBe('mated');
  expect(standOutcome(mate)).toEqual({ result: '0-1', reason: 'checkmate' });
});

test('sandbox removes the waiting, and the text format keeps the set-up', () => {
  const setup = { w: 'tw', b: null, sandbox: true } as const;
  const tokens = ['ZW', 'MB:d8', 'MB:a8', 'ZE', 'a6', 'KN:h8', 'a5', 'KN:g8', 'h6', 'ZW', 'RR:b7', 'ZE'];
  const s = replayStand(tokens, startState(undefined, setup)).state;
  expect(statusOf(run(s, 'h5'), 'zw')).toBe('ready');
  const text = writeStandPgn(tokens, {}, setup);
  expect(readStandPgn(text)).toMatchObject({ tokens, setup });
  expect(text).toContain('[WhiteStand "The World"]');
});

test('random games of The World against D4C stay legal', () => {
  for (let seed = 1; seed <= 14; seed++) {
    const random = rng(seed);
    const pick = <T>(l: T[]) => l[Math.floor(random() * l.length)];
    const setup = seed % 3 ? { w: 'tw', b: 'd4c' } as const : TW;
    let s = startState(undefined, setup);
    const tokens: string[] = [];
    for (let n = 0; n < 400; n++) {
      const over = standOutcome(s);
      if (over && over !== 'rescue') break;
      const options = over ? [] : new Chess(s.fen, { skipValidation: true }).moves({ verbose: true }).filter((m) => m.captured !== 'k').map((m) => m.san);
      let list = options.length ? [pick(options)] : [];
      for (const a of ['mb', 'kn', 'dp', 'rr'] as const) if (random() < 0.4 && statusOf(s, a) === 'ready') list.push(`${a.toUpperCase()}:${pick(strikeSquares(s, a))}`);
      if (random() < 0.4 && statusOf(s, 'zw') === 'ready') list.push('ZW');
      if (statusOf(s, 'de') === 'ready') list.push(`DE:${pick(erasable(s))}`);
      if (statusOf(s, 'nv') === 'ready') list = [`NV:${pick(valentinePawns(s))}`];
      if (statusOf(s, 'lt') === 'ready') list.push(rollLoveTrain(s, random)!);
      if (s.stop && random() < 0.3) list = ['ZE'];
      const wasStopped = !!s.stop;
      let r;
      try { r = playToken(s, pick(list)); } catch (e) {
        // In stopped time a move may be refused (no moves left, or it would expose the king later).
        if (!wasStopped) throw e;
        r = playToken(s, 'ZE');
      }
      const mover = turnOfFen(s.fen);
      s = r.state;
      tokens.push(r.ply.token);
      const b = readBoard(s.fen);
      expect([b.filter((p) => p === 'K').length, b.filter((p) => p === 'k').length]).toEqual([1, 1]);
      if (!s.stop && turnOfFen(s.fen) !== mover) expect(attackers(b, b.indexOf(mover === 'w' ? 'K' : 'k'), mover === 'w' ? 'b' : 'w')).toEqual([]);
    }
    expect(replayStand(tokens, startState(undefined, setup)).state).toEqual(s);
    if (!s.stop) expect(readStandPgn(writeStandPgn(tokens, {}, setup))).toMatchObject({ tokens, setup });
  }
}, 40_000);

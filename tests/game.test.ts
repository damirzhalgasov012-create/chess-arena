import { Chess } from 'chess.js';
import { expect, test } from 'vitest';
import { parseScore } from '../src/engine/engine.ts';
import { accuracy, formatScore, gradeMove, terminalScore, winPercent } from '../src/engine/evaluation.ts';
import { buildPgn, captured, outcomeOf, parsePgn, replay, timeoutOutcome } from '../src/game/chess.ts';
import { initialState, localReducer, type LocalState } from '../src/game/localGame.ts';

const play = (s: LocalState, sans: string[], start = 0, step = 0) =>
  sans.reduce((acc, m, i) => localReducer(acc, { type: 'move', move: m, now: start + i * step }), s);

test('every way a game can end on the board', () => {
  const end = (sans: string) => play(initialState(null), sans.split(' ')).outcome;
  expect(end('f3 e5 g4 Qh4#')).toEqual({ result: '0-1', reason: 'checkmate' });
  expect(end('Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8')).toEqual({ result: '1/2-1/2', reason: 'repetition' });
  expect(outcomeOf(new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'))?.reason).toBe('stalemate');
  expect(outcomeOf(new Chess('7k/8/6K1/8/8/8/8/8 b - - 0 1'))?.reason).toBe('insufficient');
  expect(outcomeOf(new Chess('7k/8/6K1/8/8/8/8/R7 w - - 100 90'))?.reason).toBe('fifty');
  expect(outcomeOf(new Chess())).toBeNull();
});

test('illegal moves and moves after the end are ignored', () => {
  const s = initialState(null);
  expect(localReducer(s, { type: 'move', move: 'e5', now: 0 })).toBe(s);
  const over = play(s, ['f3', 'e5', 'g4', 'Qh4#']);
  expect(localReducer(over, { type: 'undo', plies: 1, now: 0 })).toBe(over);
});

test('clock starts on the first move, then charges time and adds increment', () => {
  // Undo takes back the increment but not the time already spent thinking.
  let s = initialState({ baseMs: 180_000, incMs: 2000 });
  s = localReducer(s, { type: 'move', move: 'e4', now: 1000 });
  expect(s.ms).toEqual({ w: 180_000, b: 180_000 });
  s = localReducer(s, { type: 'move', move: 'e5', now: 6000 });
  expect(s.ms).toEqual({ w: 180_000, b: 177_000 });
  s = localReducer(s, { type: 'undo', plies: 1, now: 7000 });
  expect(s).toMatchObject({ sans: ['e4'], ms: { b: 175_000 }, since: 7000 });
});

test('flag: loss on time, or a draw when the winner has no mating material', () => {
  let s = initialState({ baseMs: 60_000, incMs: 0 });
  s = localReducer(s, { type: 'move', move: 'e4', now: 0 });
  expect(localReducer(s, { type: 'flag', now: 59_999 }).outcome).toBeNull();
  expect(localReducer(s, { type: 'move', move: 'e5', now: 60_001 })).toMatchObject({ sans: ['e4'], outcome: { result: '1-0', reason: 'timeout' } });
  expect(timeoutOutcome('7k/8/8/8/8/8/8/KQ6 w - - 0 1', 'w').reason).toBe('timeoutInsufficient');
  expect(timeoutOutcome('7k/7p/8/8/8/8/8/KQ6 w - - 0 1', 'w')).toEqual({ result: '0-1', reason: 'timeout' });
});

test('captured pieces and balance', () => {
  const { moves } = replay(['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qe5+']);
  expect(captured(moves, moves.at(-1)!.after)).toEqual({ taken: { w: ['p'], b: ['p'] }, balance: 0 });
});

test('PGN round trip, custom start position, and garbage', () => {
  const pgn = buildPgn(['e4', 'e5', 'Nf3'], { event: 'x', white: 'Айгерім', black: 'B', timeControl: '3+2', outcome: { result: '1-0', reason: 'resign' } });
  const parsed = parsePgn(pgn)!;
  expect(parsed.moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3']);
  expect(parsed.headers).toMatchObject({ White: 'Айгерім', Result: '1-0', Termination: 'resign' });
  const fen = '4k3/8/8/8/8/8/4P3/4K3 b - - 0 1';
  expect(parsePgn(`[SetUp "1"]\n[FEN "${fen}"]\n\n1... Kd7 2. e4 *`)!.startFen).toBe(fen);
  for (const bad of ['', 'hello', '1. e5 e4']) expect(parsePgn(bad)).toBeNull();
});

test('evaluation maths', () => {
  expect(winPercent({ cp: 0 })).toBe(50);
  expect(winPercent({ mate: -3 })).toBe(0);
  expect([formatScore({ cp: 35 }), formatScore({ cp: -1234 }), formatScore({ mate: -2 })]).toEqual(['+0.35', '-12.3', '-M2']);
  expect(terminalScore(replay(['f3', 'e5', 'g4', 'Qh4#']).chess.fen())?.label).toBe('0-1');
  const w = { color: 'w', lan: 'e2e4' } as const;
  const at = (cp: number, best = 'd2d4') => ({ score: { cp }, best });
  expect(gradeMove(at(0, 'e2e4'), at(-500), w)).toBe('best');
  expect(gradeMove(at(0), at(-500), w)).toBe('blunder');
  expect(gradeMove(at(0), at(-500), { ...w, color: 'b' })).toBe('excellent');
  expect(accuracy([at(0), at(0)], [w], 'w')).toBeCloseTo(100, 0);
  expect(accuracy([at(0), at(0)], [w], 'b')).toBeNull();
});

test('engine output parsing skips bound scores and flips to White\'s view', () => {
  expect(parseScore('info depth 9 score cp 450 nodes 10', -1)).toEqual({ cp: -450 });
  expect(parseScore('info depth 9 score mate -3 nodes 10', 1)).toEqual({ mate: -3 });
  expect(parseScore('info depth 9 score cp 450 upperbound nodes 10', 1)).toBeNull();
  expect(parseScore('bestmove e2e4', 1)).toBeNull();
});

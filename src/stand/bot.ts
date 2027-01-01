// Computer opponent for Stand Battle. Stockfish plays the ordinary moves; abilities are
// short-listed with a quick look at the board, then judged by Stockfish as well.
import { Chess } from 'chess.js';
import type { Engine, LevelId, Score } from '../engine/engine.ts';
import { type Color, other } from '../game/chess.ts';
import {
  attackers, type Attack, colorOf, copySquares, erasable, playToken, readBoard, rollLoveTrain, standOutcome,
  statusOf, type StandState, strikeSquares, struck, teleports, turnOfFen, valentinePawns, writeBoard,
} from './game.ts';

/** How often each level thinks about its stand at all. */
const EAGER: Record<LevelId, number> = { beginner: 0.2, easy: 0.4, intermediate: 0.7, advanced: 1, master: 1 };
const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const worth = (p: string) => VALUE[p.toLowerCase()];
const SQUARES = Array.from({ length: 64 }, (_, i) => 'abcdefgh'[i % 8] + (8 - (i >> 3)));

/** Material for `me`, minus what the opponent (to move) can win, plus a little for our threats. */
function glance(fen: string, me: Color): number {
  const b = readBoard(fen);
  let [total, loss, threat] = [0, 0, 0];
  b.forEach((p, i) => {
    if (!p) return;
    const c = colorOf(p);
    total += c === me ? worth(p) : -worth(p);
    if (p.toLowerCase() === 'k') return;
    const enemies = attackers(b, i, other(c));
    if (!enemies.length) return;
    const cheapest = Math.min(...enemies.map((e) => worth(b[e]!) || 10));
    const gain = attackers(b, i, c).length ? worth(p) - cheapest : worth(p);
    if (c === me) loss = Math.max(loss, gain);
    else threat = Math.max(threat, gain);
  });
  return total - loss + threat * 0.3;
}

const worthOf = (s: StandState, me: Color) => {
  const over = standOutcome(s);
  return glance(s.fen, me) + (over === 'rescue' ? 4 : over ? (over.result === '1/2-1/2' ? -9 : 1000) : 0);
};
/** The most valuable places to aim a blow of The World. */
function targets(s: StandState, a: Attack): string[] {
  const b = readBoard(s.fen);
  const me = turnOfFen(s.fen);
  const waiting = new Set(s.stop?.queue.flatMap((q) => struck(b, q.ability, q.square, me)));
  const value = (sq: string) => struck(b, a, sq, me).reduce((n, x) => n + (waiting.has(x) ? 0 : worth(b[SQUARES.indexOf(x)]!)), 0);
  return strikeSquares(s, a).map((sq) => ({ sq, v: value(sq) })).sort((x, y) => y.v - x.v).slice(0, 4).map((x) => x.sq);
}
/** What to do next while time is stopped: whatever leaves the best board when it starts again. */
export function stoppedToken(s: StandState): string {
  const me = turnOfFen(s.fen);
  const outcome = (token: string) => {
    try {
      return { token, value: worthOf(playToken(playToken(s, token).state, 'ZE').state, me) };
    } catch { return { token, value: -Infinity }; }
  };
  const options = (['dp', 'kn', 'mb', 'rr'] as const)
    .filter((a) => statusOf(s, a) === 'ready' && !s.stop!.queue.some((q) => q.ability === a))
    .flatMap((a) => targets(s, a).slice(0, 2).map((sq) => outcome(`${a.toUpperCase()}:${sq}`)));
  // Blows first, so that the moves can then make use of the open lines.
  const strike = options.sort((x, y) => y.value - x.value)[0];
  const now = s.stop!.acted ? outcomeNow(s, me) : -Infinity;
  if (strike && strike.value > now + 0.4) return strike.token;
  if (!s.stop!.moves) return 'ZE';
  const moves = new Chess(s.fen, { skipValidation: true }).moves({ verbose: true }).filter((m) => m.captured !== 'k')
    .map((m) => ({ m, v: glance(m.after, me) })).sort((x, y) => y.v - x.v).slice(0, 10).map(({ m }) => outcome(m.san));
  const move = moves.sort((x, y) => y.value - x.value)[0];
  return move && move.value > now + 0.4 ? move.token : 'ZE';
}
const outcomeNow = (s: StandState, me: Color) => worthOf(playToken(s, 'ZE').state, me);

interface Idea { token: string; cost: number; state: StandState; quick: number }

function ideas(s: StandState): Idea[] {
  const me = turnOfFen(s.fen);
  const board = readBoard(s.fen);
  const out: Idea[] = [];
  const add = (tokens: string[], cost: (token: string) => number) => {
    const list = tokens.map((token) => {
      const { state } = playToken(s, token);
      const over = standOutcome(state);
      const bonus = over === 'rescue' ? 4 : over ? (over.result === '1/2-1/2' ? -9 : 1000) : 0;
      return { token, state, cost: cost(token), quick: glance(state.fen, me) + bonus - cost(token) };
    });
    out.push(...list.sort((a, b) => b.quick - a.quick).slice(0, 3));
  };
  // Playing a token costs much more than glancing at a board, so glance first.
  const best = (from: string[], targets: (st: StandState, sq: string) => string[], copy: boolean) => from.flatMap((sq) => {
    const piece = board[SQUARES.indexOf(sq)]!;
    return targets(s, sq).map((to) => {
      const promotes = piece.toLowerCase() === 'p' && /[18]/.test(to);
      const b = [...board];
      if (!copy) b[SQUARES.indexOf(sq)] = null;
      b[SQUARES.indexOf(to)] = promotes ? (me === 'w' ? 'Q' : 'q') : piece;
      const king = b.indexOf(me === 'w' ? 'k' : 'K');
      return { t: `${copy ? 'PS' : 'BW'}:${sq}${to}${promotes ? '=Q' : ''}`, v: glance(writeBoard(b), me) + (attackers(b, king, me).length ? 1.5 : 0) };
    });
  }).sort((a, b) => b.v - a.v).slice(0, 8).map((x) => x.t);
  // Equal blows: the donut punch goes first, because it can be aimed at the fewest pieces.
  for (const a of ['dp', 'kn', 'mb', 'rr'] as const) {
    if (statusOf(s, a) === 'ready') add(targets(s, a).map((sq) => `${a.toUpperCase()}:${sq}`), () => (a === 'rr' ? 0.8 : 0.2));
  }
  if (statusOf(s, 'zw') === 'ready') {
    // Play the whole of stopped time in our head and judge where it leads.
    let state = playToken(s, 'ZW').state;
    for (let i = 0; i < 9; i++) {
      const token = stoppedToken(state);
      state = playToken(state, token).state;
      if (token === 'ZE') break;
    }
    if (!state.stop && turnOfFen(state.fen) !== me) out.push({ token: 'ZW', state, cost: 2, quick: worthOf(state, me) - 2 });
  }
  const mine = SQUARES.filter((_, i) => board[i] && colorOf(board[i]!) === me);
  const checked = attackers(board, board.indexOf(me === 'w' ? 'K' : 'k'), other(me)).length > 0;

  if (statusOf(s, 'de') === 'ready') add(erasable(s).map((sq) => `DE:${sq}`), () => 0.2);
  if (statusOf(s, 'bw') === 'ready') {
    add(best(mine.filter((sq) => checked || board[SQUARES.indexOf(sq)]!.toLowerCase() !== 'k'), teleports, false), () => 1.2);
  }
  if (statusOf(s, 'ps') === 'ready') {
    // A copy is only here for three turns, so most of its value is discounted.
    add(best(mine, copySquares, true), (t) => worth(board[SQUARES.indexOf(t.slice(3, 5))]!) * 0.7 + 0.5);
  }
  return out;
}

const points = (s: Score, me: Color) => ('mate' in s ? Math.sign(s.mate) * (100 - Math.min(50, Math.abs(s.mate))) : s.cp / 100) * (me === 'w' ? 1 : -1);
function impossible(board: (string | null)[], c: Color): boolean {
  const count = (kind: string) => board.filter((p) => p && colorOf(p) === c && p.toLowerCase() === kind).length;
  const promoted = Math.max(0, count('q') - 1) + ['r', 'b', 'n'].reduce((n, k) => n + Math.max(0, count(k) - 2), 0);
  return count('p') + promoted > 8;
}
/**
 * Stockfish crashes on material no real game can have (over 16 pieces a side, or three
 * rooks with all eight pawns), which copies make possible. Leaves out the pawns that matter least (edge files first); null if that would expose the wrong king.
 */
export function trimmed(fen: string): string | null {
  const board = readBoard(fen);
  const waiting = other(turnOfFen(fen));
  for (const c of ['w', 'b'] as const) {
    while (impossible(board, c)) {
      const pawns = board.flatMap((p, i) => (p === (c === 'w' ? 'P' : 'p') ? [i] : []))
        .sort((x, y) => Math.abs(3.5 - (y % 8)) - Math.abs(3.5 - (x % 8)));
      const spare = pawns.find((i) => {
        const p = board[i];
        board[i] = null;
        const safe = !attackers(board, board.indexOf(waiting === 'w' ? 'K' : 'k'), other(waiting)).length;
        board[i] = p;
        return safe;
      });
      if (spare === undefined) return null;
      board[spare] = null;
    }
  }
  const [, ...rest] = fen.split(' ');
  return [writeBoard(board), ...rest].join(' ');
}

interface Choice { move: string | { from: string; to: string; promotion?: string }; score: number }

/** Next token for the side to move, or null if the search was cancelled or mate stands. */
export async function botToken(engine: Engine, s: StandState, level: { id: LevelId; depth: number }, budget: number): Promise<Choice | null> {
  if (s.stop) return { move: stoppedToken(s), score: 0 };
  const me = turnOfFen(s.fen);
  const judge = async (st: StandState) => {
    const over = standOutcome(st);
    if (over && over !== 'rescue') return over.result === '1/2-1/2' ? 0 : 1000;
    const fen = over ? null : trimmed(st.fen);
    if (!fen) return glance(st.fen, me) + (over ? 4 : 0);
    const r = await engine.search(fen, [], { depth: Math.min(8, level.depth), movetime: Math.max(20, budget / 12) });
    if (!r) throw new Error('cancelled');
    return r.score ? points(r.score, me) : glance(st.fen, me);
  };
  const loveTrain = async () => {
    if (statusOf(s, 'lt') !== 'ready') return null;
    let sum = 0;
    for (let i = 0; i < 3; i++) sum += await judge(playToken(s, rollLoveTrain(s)!).state);
    return { move: 'LT', score: sum / 3 };
  };
  const legal = new Chess(s.fen, { skipValidation: true }).moves({ verbose: true });
  /** A decent move without the engine. */
  const simple = (): Choice => {
    const list = legal.map((m) => ({ move: m.san, score: glance(m.after, me) + Math.random() * 0.2 })).sort((a, b) => b.score - a.score);
    return list.find(({ move }) => { const o = standOutcome(playToken(s, move).state); return !o || o === 'rescue' || o.result !== '1/2-1/2'; }) ?? list[0];
  };
  let choice: Choice | null = null;
  try {
    if (standOutcome(s) === 'rescue') {
      const options = [await loveTrain()];
      if (statusOf(s, 'nv') === 'ready') {
        const pawns = valentinePawns(s).map((p) => ({ move: `NV:${p}`, state: playToken(s, `NV:${p}`).state }))
          .sort((a, b) => glance(b.state.fen, me) - glance(a.state.fen, me)).slice(0, 3);
        for (const p of pawns) options.push({ move: p.move, score: await judge(p.state) });
      }
      return options.filter((o) => o !== null).sort((a, b) => b.score - a.score)[0] ?? null;
    }

    const fen = trimmed(s.fen);
    const found = fen ? await engine.search(fen, [], { depth: level.depth, movetime: budget / 2 }) : { best: null, score: null };
    if (!found) return null;
    choice = simple();
    const best = found.best;
    if (best && legal.some((m) => m.lan === best)) {
      const move = { from: best.slice(0, 2), to: best.slice(2, 4), promotion: best[4] };
      const score = found.score ? points(found.score, me) : 0;
      const over = standOutcome(playToken(s, move).state);
      // The engine doesn't see repetitions here; don't throw a good position away on one.
      if (!(over && over !== 'rescue' && over.result === '1/2-1/2' && score > 1)) choice = { move, score };
    }
    if (Math.random() > EAGER[level.id]) return choice;

    const train = await loveTrain();
    if (train && train.score - 0.6 > choice.score) choice = train;
    for (const idea of ideas(s).sort((a, b) => b.quick - a.quick).slice(0, 5)) {
      const score = (await judge(idea.state)) - idea.cost;
      if (score > choice.score + 0.3) choice = { move: idea.token, score };
    }
    return choice;
  } catch (e) {
    if ((e as Error).message === 'cancelled') return null;
    // If the engine fails, the game still goes on.
    if (choice || legal.length) return choice ?? simple();
    const pawn = valentinePawns(s)[0];
    return statusOf(s, 'nv') === 'ready' && pawn ? { move: `NV:${pawn}`, score: 0 } : { move: 'LT', score: 0 };
  }
}

import { Chess } from 'chess.js';
import type { Color, Move } from '../game/chess.ts';
import type { Score } from './engine.ts';

/** White's winning chances, 0-100. Same curve Lichess publishes. */
export function winPercent(s: Score): number {
  if ('mate' in s) return s.mate > 0 ? 100 : 0;
  const cp = Math.max(-1500, Math.min(1500, s.cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

export function formatScore(s: Score): string {
  if ('mate' in s) return `${s.mate < 0 ? '-' : ''}M${Math.abs(s.mate)}`;
  const v = s.cp / 100;
  return `${v > 0 ? '+' : ''}${v.toFixed(Math.abs(v) >= 10 ? 1 : 2)}`;
}

/** Finished positions have an exact value and must not go to the engine. */
export function terminalScore(fen: string): { score: Score; label: string } | null {
  const chess = new Chess(fen, { skipValidation: true });
  if (chess.isCheckmate()) {
    return chess.turn() === 'b' ? { score: { mate: 1 }, label: '1-0' } : { score: { mate: -1 }, label: '0-1' };
  }
  if (chess.isStalemate() || chess.isInsufficientMaterial()) return { score: { cp: 0 }, label: '½' };
  return null;
}

export type Grade = 'best' | 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';
export const GRADES: Grade[] = ['best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'];
export const GRADE_ICON: Record<Grade, string> = {
  best: '★', excellent: '✓✓', good: '✓', inaccuracy: '?!', mistake: '?', blunder: '??',
};

export interface Evaluated { score: Score; best: string | null; label?: string }

const lossFor = (before: Score, after: Score, mover: Color) =>
  Math.max(0, (winPercent(before) - winPercent(after)) * (mover === 'w' ? 1 : -1));

export function gradeMove(before: Evaluated, after: Evaluated, move: Pick<Move, 'color' | 'lan'>): Grade {
  if (before.best === move.lan) return 'best';
  const loss = lossFor(before.score, after.score, move.color);
  if (loss >= 15) return 'blunder';
  if (loss >= 10) return 'mistake';
  if (loss >= 5) return 'inaccuracy';
  return loss >= 2 ? 'good' : 'excellent';
}

/** Average per-move accuracy (0-100) of one side, or null if it has no evaluated moves. */
export function accuracy(evals: (Evaluated | undefined)[], moves: Pick<Move, 'color'>[], side: Color): number | null {
  const values: number[] = [];
  moves.forEach((m, i) => {
    const [before, after] = [evals[i], evals[i + 1]];
    if (m.color !== side || !before || !after) return;
    const v = 103.1668 * Math.exp(-0.04354 * lossFor(before.score, after.score, side)) - 3.1669;
    values.push(Math.max(0, Math.min(100, v)));
  });
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

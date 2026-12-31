import { Chess, type Move } from 'chess.js';
import type { Color, Outcome } from '../../supabase/functions/game/rules.ts';

export * from '../../supabase/functions/game/rules.ts';
export type { Move };

export interface MoveInput { from: string; to: string; promotion?: string }

export function replay(sans: string[]): { chess: Chess; moves: Move[] } {
  const chess = new Chess();
  const moves = sans.map((s) => chess.move(s));
  return { chess, moves };
}

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** Pieces each side has taken, plus the material balance (positive = White ahead). */
export function captured(moves: Move[], fen: string) {
  const taken: Record<Color, string[]> = { w: [], b: [] };
  for (const m of moves) if (m.captured) taken[m.color].push(m.captured);
  for (const c of ['w', 'b'] as const) taken[c].sort((a, b) => VALUE[a] - VALUE[b]);
  let balance = 0;
  for (const ch of fen.split(' ')[0]) {
    const v = VALUE[ch.toLowerCase()];
    if (v) balance += ch === ch.toUpperCase() ? v : -v;
  }
  return { taken, balance };
}

export function kingInCheck(fen: string): string | null {
  const chess = new Chess(fen, { skipValidation: true });
  return chess.inCheck() ? chess.findPiece({ type: 'k', color: chess.turn() })[0] : null;
}

export interface PgnInfo { white: string; black: string; event: string; timeControl?: string; outcome: Outcome | null }

export function buildPgn(sans: string[], info: PgnInfo): string {
  const { chess } = replay(sans);
  chess.setHeader('Event', info.event);
  chess.setHeader('Date', new Date().toISOString().slice(0, 10).replaceAll('-', '.'));
  chess.setHeader('White', info.white);
  chess.setHeader('Black', info.black);
  chess.setHeader('Result', info.outcome?.result ?? '*');
  if (info.timeControl) chess.setHeader('TimeControl', info.timeControl);
  if (info.outcome) chess.setHeader('Termination', info.outcome.reason);
  return chess.pgn();
}

export interface ParsedGame { headers: Record<string, string>; moves: Move[]; startFen: string }

/** Returns null when the text is not a game with at least one legal move. */
export function parsePgn(pgn: string): ParsedGame | null {
  const chess = new Chess();
  try {
    chess.loadPgn(pgn.trim());
  } catch {
    return null;
  }
  const moves = chess.history({ verbose: true });
  if (!moves.length) return null;
  return { headers: chess.getHeaders(), moves, startFen: moves[0].before };
}

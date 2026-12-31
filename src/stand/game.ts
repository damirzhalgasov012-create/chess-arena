import { type Color, type Outcome, outcomeOf, pgnHeaders, type PgnInfo, replay } from '../game/chess.ts';
import { classicRules, type Rules } from '../game/localGame.ts';
import {
  type Ability, pauseFor, playToken, replayStand, standOutcome, START, startState, type StandPly, type StandState, turnOfFen, writeStandPgn,
} from '../../supabase/functions/game/stand.ts';

export * from '../../supabase/functions/game/stand.ts';

/** What the screens need to know about a move, classic or not. */
export type Ply = Pick<StandPly, 'san' | 'color' | 'before' | 'after' | 'from' | 'to'> & Partial<StandPly>;

export interface Position {
  moves: Ply[]; turn: Color; stand: StandState | null;
  outcome: Outcome | null;
  /** Checkmate that can still be answered with an ability. */
  rescue: boolean;
}
export function playOut(sans: string[], stands: string | null): Position {
  if (stands === null) {
    const { chess, moves } = replay(sans);
    return { moves, turn: chess.turn(), stand: null, outcome: outcomeOf(chess), rescue: false };
  }
  const { state, plies } = replayStand(sans, startState(START, stands));
  const over = standOutcome(state);
  return { moves: plies, turn: turnOfFen(state.fen), stand: state, outcome: over === 'rescue' ? null : over, rescue: over === 'rescue' };
}

const standRules = (stands: string, fast: boolean): Rules => ({
  fen: (sans) => replayStand(sans, startState(START, stands)).state.fen,
  play(sans, move) {
    const { state, ply } = playToken(replayStand(sans, startState(START, stands)).state, move);
    const over = standOutcome(state);
    return {
      sans: [...sans, ply.token], outcome: over === 'rescue' ? null : over,
      pause: pauseFor(ply.ability, fast), bonus: ply.ability !== 'nv',
    };
  },
});
export const rulesFor = (stands: string | null, fast: boolean) => (stands === null ? classicRules : standRules(stands, fast));

export const ABILITY_NAME: Record<Ability, string> = {
  bw: 'Between Worlds', ps: 'Parallel Self', de: 'Double Existence', nv: 'The New Valentine', lt: 'Love Train',
};
export const ABILITY_ICON: Record<Ability, string> = { bw: '◎', ps: '⧉', de: '✸', nv: '♔', lt: '☀' };

export const buildStandPgn = (tokens: string[], info: PgnInfo, stands = 'wb') => writeStandPgn(tokens, pgnHeaders(info), stands);

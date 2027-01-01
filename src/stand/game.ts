import { type Color, type Outcome, outcomeOf, pgnHeaders, type PgnInfo, replay } from '../game/chess.ts';
import { classicRules, type Rules } from '../game/localGame.ts';
import {
  type Ability, pauseFor, playToken, replayStand, type Setup, standOutcome, START, startState, STOP_MS, type StandPly, type StandState, turnOfFen, writeStandPgn,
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
export function playOut(sans: string[], setup: Setup | null): Position {
  if (!setup) {
    const { chess, moves } = replay(sans);
    return { moves, turn: chess.turn(), stand: null, outcome: outcomeOf(chess), rescue: false };
  }
  const { state, plies } = replayStand(sans, startState(START, setup));
  const over = standOutcome(state);
  return { moves: plies, turn: turnOfFen(state.fen), stand: state, outcome: over === 'rescue' ? null : over, rescue: over === 'rescue' };
}

const standRules = (setup: Setup, fast: boolean): Rules => ({
  fen: (sans) => replayStand(sans, startState(START, setup)).state.fen,
  play(sans, move) {
    const { state, ply } = playToken(replayStand(sans, startState(START, setup)).state, move);
    const over = standOutcome(state);
    return {
      sans: [...sans, ply.token], outcome: over === 'rescue' ? null : over,
      pause: pauseFor(ply, fast), bonus: turnOfFen(state.fen) !== ply.color,
      stop: !state.stop ? undefined : ply.ability === 'zw' ? STOP_MS : 'goesOn',
    };
  },
});
export const rulesFor = (setup: Setup | null, fast: boolean) => (setup ? standRules(setup, fast) : classicRules);

export const ABILITY_NAME: Record<Ability, string> = {
  bw: 'Between Worlds', ps: 'Parallel Self', de: 'Double Existence', nv: 'The New Valentine', lt: 'Love Train',
  zw: 'ZA WARUDO!', mb: 'MUDA Barrage', kn: 'Checkmate Da!', dp: 'Donut Punch', rr: 'ROAD ROLLER DA!', ze: 'ZERO',
};
export const ABILITY_ICON: Record<Ability, string> = { bw: '◎', ps: '⧉', de: '✸', nv: '♔', lt: '☀', zw: '◷', mb: '✊', kn: '†', dp: '◉', rr: '▣', ze: '▶' };

export const buildStandPgn = (tokens: string[], info: PgnInfo, setup: Setup) => writeStandPgn(tokens, pgnHeaders(info), setup);

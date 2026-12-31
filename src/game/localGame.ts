import { type Color, type MoveInput, type Outcome, other, outcomeOf, replay, timeoutOutcome } from './chess.ts';

export interface Clocks { w: number; b: number }

export interface LocalState {
  sans: string[];
  timed: boolean;
  incMs: number;
  /** Time left at `since`; the side to move is running when `since` is set. */
  ms: Clocks;
  since: number | null;
  /** Clocks as each ply was played, before its increment, so undo can restore them. */
  log: Clocks[];
  outcome: Outcome | null;
}

export type LocalAction =
  | { type: 'move'; move: MoveInput | string; now: number }
  | { type: 'undo'; plies: number; now: number }
  | { type: 'flag'; now: number }
  | { type: 'end'; outcome: Outcome; now: number }
  | { type: 'reset'; state: LocalState };

export function initialState(time: { baseMs: number; incMs: number } | null): LocalState {
  const ms = time?.baseMs ?? 0;
  return {
    sans: [], timed: !!time, incMs: time?.incMs ?? 0,
    ms: { w: ms, b: ms }, since: null, log: [], outcome: null,
  };
}

export const turnOf = (s: LocalState): Color => (s.sans.length % 2 ? 'b' : 'w');

export function remaining(ms: number, since: number | null, now: number): number {
  return since === null ? ms : Math.max(0, ms - Math.max(0, now - since));
}

function settle(s: LocalState, now: number): Clocks {
  const turn = turnOf(s);
  return { ...s.ms, [turn]: remaining(s.ms[turn], s.since, now) };
}

export function localReducer(s: LocalState, a: LocalAction): LocalState {
  if (a.type === 'reset') return a.state;
  if (s.outcome) return s;
  const turn = turnOf(s);
  const ms = settle(s, a.now);
  const flagged = s.timed && s.since !== null && ms[turn] <= 0;

  if (flagged) {
    return { ...s, ms, since: null, outcome: timeoutOutcome(replay(s.sans).chess.fen(), turn) };
  }
  switch (a.type) {
    case 'flag':
      return s;
    case 'end':
      return { ...s, ms, since: null, outcome: a.outcome };
    case 'undo': {
      const plies = Math.min(a.plies, s.sans.length);
      if (!plies) return s;
      const keep = s.sans.length - plies;
      return {
        ...s, sans: s.sans.slice(0, keep), ms: s.log[keep], log: s.log.slice(0, keep),
        since: s.timed && keep > 0 ? a.now : null,
      };
    }
    case 'move': {
      const { chess } = replay(s.sans);
      try {
        chess.move(a.move);
      } catch {
        return s;
      }
      const outcome = outcomeOf(chess);
      // The clock starts with White's first move, which earns no increment.
      const bonus = s.timed && s.since !== null ? s.incMs : 0;
      return {
        ...s, sans: chess.history(), log: [...s.log, ms],
        ms: { ...ms, [turn]: ms[turn] + bonus },
        since: s.timed && !outcome ? a.now : null, outcome,
      };
    }
  }
}

export const opponentWins = (loser: Color): Outcome => ({ result: other(loser) === 'w' ? '1-0' : '0-1', reason: 'resign' });

import { type Color, type MoveInput, type Outcome, other, outcomeOf, replay, timeoutOutcome } from './chess.ts';

/** Move rules behind the clocks and history: classic chess or Stand Battle. */
export interface Rules {
  fen(sans: string[]): string;
  /** Throws on an illegal move. `pause`: ms the clocks wait; `bonus`: the move earns its increment. */
  play(sans: string[], move: MoveInput | string): { sans: string[]; outcome: Outcome | null; pause: number; bonus: boolean; /** Time is stopped: for how many ms from now, or still. */ stop?: number | 'goesOn' };
}
export const classicRules: Rules = {
  fen: (sans) => replay(sans).chess.fen(),
  play(sans, move) {
    const { chess } = replay(sans);
    chess.move(move);
    return { sans: chess.history(), outcome: outcomeOf(chess), pause: 0, bonus: true };
  },
};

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
  /** While time is stopped in a Stand Battle: when it starts again. No clock runs before that. */
  stopEnds?: number;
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

export function remaining(ms: number, since: number | null, now: number): number {
  return since === null ? ms : Math.max(0, ms - Math.max(0, now - since));
}

function settle(s: LocalState, turn: Color, now: number): Clocks {
  return { ...s.ms, [turn]: remaining(s.ms[turn], s.since, now) };
}

export const createReducer = (rules: Rules) => (s: LocalState, a: LocalAction): LocalState => {
  if (a.type === 'reset') return a.state;
  if (s.outcome) return s;
  const fen = rules.fen(s.sans);
  const turn = fen.split(' ')[1] as Color;
  const ms = settle(s, turn, a.now);
  const flagged = s.timed && s.since !== null && ms[turn] <= 0;

  if (flagged) {
    return { ...s, ms, since: null, outcome: timeoutOutcome(fen, turn) };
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
        since: s.timed && keep > 0 ? a.now : null, stopEnds: undefined,
      };
    }
    case 'move': {
      let played: ReturnType<Rules['play']>;
      try {
        played = rules.play(s.sans, a.move);
      } catch {
        return s;
      }
      const { sans, outcome, pause, stop } = played;
      const stopEnds = !stop ? undefined : pause + (stop === 'goesOn' ? s.stopEnds ?? a.now : a.now + stop);
      // The clock starts with White's first move, which earns no increment.
      const bonus = s.timed && s.since !== null && played.bonus ? s.incMs : 0;
      return {
        ...s, sans, log: [...s.log, ms],
        ms: { ...ms, [turn]: ms[turn] + bonus },
        since: s.timed && !outcome ? stopEnds ?? a.now + pause : null, outcome, stopEnds,
      };
    }
  }
};
export const localReducer = createReducer(classicRules);

export const opponentWins = (loser: Color): Outcome => ({ result: other(loser) === 'w' ? '1-0' : '0-1', reason: 'resign' });

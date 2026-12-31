import type { LevelId } from '../engine/engine.ts';
import { findTime, type TimeChoice } from '../lib/timeControls.ts';
import type { Color } from './chess.ts';
import { initialState, type LocalState } from './localGame.ts';

export type LocalConfig = { id: string; time: TimeChoice; stand?: boolean } & (
  | { mode: 'computer'; level: LevelId; choice: Color | 'random'; human: Color; /** Stand games: false leaves the computer without one. */ botStand?: boolean }
  | { mode: 'friend'; names: Record<Color, string> }
);
export interface SavedLocal { config: LocalConfig; state: LocalState }
export const LOCAL_KEY = 'localGame';

type Without<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** Gives a set-up a fresh id and rolls the colour if it is random. */
export function newConfig(c: Without<LocalConfig, 'id' | 'human'>): LocalConfig {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  if (c.mode === 'friend') return { ...c, id };
  const human = c.choice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : c.choice;
  return { ...c, id, human };
}
export const freshState = (c: LocalConfig) => initialState(findTime(c.time));

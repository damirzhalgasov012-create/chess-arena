import type { LevelId } from '../engine/engine.ts';
import { findTime, type TimeChoice } from '../lib/timeControls.ts';
import type { Color } from './chess.ts';
import type { Setup, StandId } from '../../supabase/functions/game/stand.ts';
import { initialState, type LocalState } from './localGame.ts';

export type LocalConfig = { id: string; time: TimeChoice; /** Stand Battle: `mine` is the user's stand (White's on one device). */ stand?: { mine: StandId | null; other: StandId | null; sandbox?: boolean } } & (
  | { mode: 'computer'; level: LevelId; choice: Color | 'random'; human: Color }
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
export function setupOf(c: LocalConfig): Setup | null {
  if (!c.stand) return null;
  const { mine, other, sandbox } = c.stand;
  return c.mode === 'computer' && c.human === 'b' ? { w: other, b: mine, sandbox } : { w: mine, b: other, sandbox };
}
export const freshState = (c: LocalConfig) => initialState(findTime(c.time));

import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';
import { setVolume } from './sounds.ts';
import { load, save } from './storage.ts';

export type FxMode = 'full' | 'quick' | 'calm' | 'off';
export const FX_MODES: FxMode[] = ['full', 'quick', 'calm', 'off'];
export interface Settings {
  sound: boolean; autoFlip: boolean; evalBar: boolean; legalMoves: boolean;
  /** Percent. */
  volume: number; standVolume: number;
  standFx: FxMode;
}
const DEFAULTS: Settings = { sound: true, autoFlip: true, evalBar: true, legalMoves: true, volume: 100, standVolume: 80,
  standFx: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'calm' : 'full',
};

const Ctx = createContext<{ settings: Settings; set: (patch: Partial<Settings>) => void }>(null!);
export const useSettings = () => useContext(Ctx);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(() => ({ ...DEFAULTS, ...load<Settings>('local', 'settings') }));
  useEffect(() => setVolume(settings.volume / 100), [settings.volume]);
  const set = (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    save('local', 'settings', next);
  };
  return <Ctx value={{ settings, set }}>{children}</Ctx>;
}

import { createContext, type ReactNode, useContext, useState } from 'react';
import { load, save } from './storage.ts';

export interface Settings { sound: boolean; autoFlip: boolean; evalBar: boolean; legalMoves: boolean }
const DEFAULTS: Settings = { sound: true, autoFlip: true, evalBar: true, legalMoves: true };

const Ctx = createContext<{ settings: Settings; set: (patch: Partial<Settings>) => void }>(null!);
export const useSettings = () => useContext(Ctx);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(() => ({ ...DEFAULTS, ...load<Settings>('local', 'settings') }));
  const set = (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    save('local', 'settings', next);
  };
  return <Ctx value={{ settings, set }}>{children}</Ctx>;
}

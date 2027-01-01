import { useTranslation } from 'react-i18next';
import { load, save } from '../lib/storage.ts';
import { STAND_NAME, type StandId } from './game.ts';
import { StandFigure } from './StandFigure.tsx';

const CHOICES: (StandId | null)[] = ['d4c', 'tw', null];
export const savedStand = (): StandId | null => {
  const v = load<StandId | 'none'>('local', 'stand');
  return v === 'none' ? null : v === 'tw' ? 'tw' : 'd4c';
};
export const saveStand = (v: StandId | null) => save('local', 'stand', v ?? 'none');

/** D4C, The World or no stand at all. */
export function StandPicker({ label, value, onChange, small }: { label: string; value: StandId | null; onChange: (v: StandId | null) => void; small?: boolean }) {
  const { t } = useTranslation();
  return (
    <>
      <h3>{label}</h3>
      <div className={`stand-cards ${small ? 'small' : ''}`} role="group" aria-label={label}>
        {CHOICES.map((id) => (
          <button key={id ?? 'none'} type="button" className={`stand-card ${id ?? 'none'} ${value === id ? 'selected' : ''}`} aria-pressed={value === id} onClick={() => onChange(id)}>
            {!small && <span className="portrait">{id ? <StandFigure id={id} /> : <i>∅</i>}</span>}
            <b>{id ? STAND_NAME[id] : t('stand.none')}</b>
          </button>
        ))}
      </div>
    </>
  );
}

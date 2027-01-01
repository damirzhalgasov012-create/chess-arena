import { useTranslation } from 'react-i18next';
import { ABILITIES, type Ply } from './game.ts';

/** The World's last few events in words, newest first. */
export function StandLog({ moves, index }: { moves: Ply[]; index: number }) {
  const { t } = useTranslation();
  const events = moves.slice(0, index).flatMap((p, i) => {
    const a = p.ability;
    if (a !== 'ze' && !(a && ABILITIES.tw.includes(a))) return [];
    const kind = a === 'zw' || a === 'ze' ? (a === 'ze' && p.hits?.length ? 'zeHits' : a) : p.stop ? `${a}Held` : a;
    return [{ i, text: t(`stand.log.${kind}`, { square: p.from, count: p.hits?.length ?? 0 }) }];
  }).slice(-3).reverse();
  if (!events.length) return null;
  return (
    <ul className="stand-log" aria-live="polite" aria-label={t('stand.log.title')}>
      {events.map((e) => <li key={e.i}>{e.text}</li>)}
    </ul>
  );
}

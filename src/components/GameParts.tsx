import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatScore, type Grade, GRADE_ICON, winPercent } from '../engine/evaluation.ts';
import type { LiveEval } from '../engine/useEvaluation.ts';
import type { Color, Move } from '../game/chess.ts';
import { remaining } from '../game/localGame.ts';
import { Avatar, PieceIcon } from './ui.tsx';

export interface PlayerInfo { name: string; avatar: string; rating?: number; note?: string }
export interface ClockInfo { ms: Record<Color, number>; since: number | null; active: Color | null }

export function formatClock(ms: number): string {
  if (ms < 20_000) return `0:${(Math.floor(ms / 100) / 10).toFixed(1).padStart(4, '0')}`;
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function Clock({ clock, side }: { clock: ClockInfo; side: Color }) {
  const [, tick] = useState(0);
  const active = clock.active === side;
  const running = active && clock.since !== null;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => tick((n) => n + 1), 100);
    return () => clearInterval(timer);
  }, [running]);
  const left = running ? remaining(clock.ms[side], clock.since, Date.now()) : clock.ms[side];
  return (
    <div role="timer" className={`clock ${side === 'w' ? 'white' : 'black'} ${active ? 'active' : ''} ${left < 20_000 ? 'low' : ''}`}>
      {formatClock(left)}
    </div>
  );
}

export function PlayerBar({ player, side, taken, lead, clock }: {
  player: PlayerInfo; side: Color; taken: string[]; lead: number; clock: ClockInfo | null;
}) {
  const { t } = useTranslation();
  const enemy = side === 'w' ? 'b' : 'w';
  return (
    <div className="player-bar" data-side={side}>
      <Avatar id={player.avatar} />
      <div className="player-text">
        <div className="player-name">
          <b>{player.name}</b>
          {player.rating !== undefined && <span className="muted">({player.rating})</span>}
          {player.note && <span className="muted note">{player.note}</span>}
        </div>
        <div className="captured" aria-label={t('game.captured')} title={t('game.captured')}>
          {taken.map((p, i) => (
            <span key={i} className={p === taken[i - 1] ? 'same' : ''}><PieceIcon code={enemy + p.toUpperCase()} /></span>
          ))}
          {lead > 0 && <em>+{lead}</em>}
        </div>
      </div>
      {clock && <Clock clock={clock} side={side} />}
    </div>
  );
}

export function EvalBar({ value, orientation }: { value: LiveEval | null; orientation: Color }) {
  const { t } = useTranslation();
  const white = value ? winPercent(value.score) : 50;
  const text = value ? (value.label ?? formatScore(value.score)) : '0.00';
  const short = value?.label ?? (value && 'cp' in value.score ? Math.abs(value.score.cp / 100).toFixed(1) : text.replace('-', ''));
  const label = t('game.evaluation', { value: text });
  return (
    <div className={`eval-bar ${orientation === 'b' ? 'flipped' : ''}`} role="meter" aria-label={t('game.evalBar')}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(white)} aria-valuetext={label} title={label}>
      <div className="eval-white" style={{ height: `${white}%` }} />
      <span className={white >= 50 ? 'on-white' : 'on-black'}>{short}</span>
    </div>
  );
}

export function MoveList({ moves, index, onSelect, grades, scores }: {
  moves: Pick<Move, 'san' | 'color' | 'before'>[]; index: number; onSelect: (ply: number) => void;
  grades?: (Grade | undefined)[]; scores?: (string | undefined)[];
}) {
  const { t } = useTranslation();
  const list = useRef<HTMLDivElement>(null);
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Scroll only the list, never the page.
    const [box, el] = [list.current, current.current];
    if (!box || !el) return;
    const [b, r] = [box.getBoundingClientRect(), el.getBoundingClientRect()];
    if (r.top < b.top) box.scrollTop -= b.top - r.top;
    else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom;
  }, [index, moves.length]);

  // Imported games may start with Black, and in Stand Battle a side can move twice in a row.
  const rows: { n: string; w: number; b: number }[] = [];
  moves.forEach((m, i) => {
    const last = rows.at(-1);
    if (m.color === 'w' || !last || last.b >= 0) rows.push({ n: m.before.split(' ')[5], w: -1, b: -1 });
    rows.at(-1)![m.color] = i;
  });
  const cell = (ply: number) => {
    const m = moves[ply];
    if (!m) return <span className="ply">{ply === -1 ? '' : '…'}</span>;
    const grade = grades?.[ply];
    return (
      <button ref={ply + 1 === index ? current : undefined} className={`ply ${ply + 1 === index ? 'current' : ''}`} onClick={() => onSelect(ply + 1)}>
        {grade && <i className={`grade grade-${grade}`} title={t(`review.grade.${grade}`)}>{GRADE_ICON[grade]}</i>}
        <span>{m.san}</span>
        {scores?.[ply] && <small>{scores[ply]}</small>}
      </button>
    );
  };
  return (
    <div className="move-list" ref={list} aria-label={t('game.moves')}>
      {!moves.length && <p className="muted center">{t('game.noMoves')}</p>}
      {rows.map((r, i) => (
        <div className="move-row" key={i}>
          <span className="num">{r.n}.</span>
          {cell(r.w < 0 ? -2 : r.w)}{cell(r.b)}
        </div>
      ))}
    </div>
  );
}

export function StepButtons({ index, max, go }: { index: number; max: number; go: (i: number) => void }) {
  const { t } = useTranslation();
  const btn = (icon: string, label: string, to: number, off: boolean) => (
    <button className="btn step" disabled={off} onClick={() => go(to)} aria-label={label} title={label}>{icon}</button>
  );
  return (
    <div className="steps">
      {btn('⏮', t('game.first'), 0, index === 0)}
      {btn('◀', t('game.prev'), index - 1, index === 0)}
      {btn('▶', t('game.next'), index + 1, index === max)}
      {btn('⏭', t('game.last'), max, index === max)}
    </div>
  );
}

export function useArrowKeys(index: number, max: number, go: (i: number) => void) {
  const ref = useRef({ index, max, go });
  ref.current = { index, max, go };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if ((e.target as HTMLElement).closest?.('input, textarea, select, [role=dialog]')) return;
      const { index, max, go } = ref.current;
      const to = { ArrowLeft: index - 1, ArrowRight: index + 1, ArrowUp: 0, ArrowDown: max, Home: 0, End: max }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      go(Math.max(0, Math.min(max, to)));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

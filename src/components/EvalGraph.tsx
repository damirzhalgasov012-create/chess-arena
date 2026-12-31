import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type Evaluated, formatScore, type Grade, winPercent } from '../engine/evaluation.ts';
import type { Move } from '../game/chess.ts';

const H = 96;
/** White's winning chances over the game: light area = White, dark = Black. */
export function EvalGraph({ evals, grades, moves, index, onSelect }: {
  evals: (Evaluated | undefined)[]; grades: (Grade | undefined)[]; moves: Move[]; index: number; onSelect: (ply: number) => void;
}) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const observer = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  const last = evals.length - 1;
  const x = (i: number) => (last ? (i / last) * width : 0);
  const y = (e: Evaluated) => H - (winPercent(e.score) / 100) * H;
  const points: [number, number][] = [];
  evals.forEach((e, i) => { if (e) points.push([x(i), y(e)]); });
  const line = points.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(' L');
  const at = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    return Math.max(0, Math.min(last, Math.round(((clientX - r.left) / r.width) * last)));
  };
  const shown = hover !== null ? evals[hover] : undefined;

  return (
    <div className="graph" ref={box} role="img" aria-label={t('review.graph')}
      onPointerMove={(e) => setHover(at(e.clientX))} onPointerLeave={() => setHover(null)} onClick={(e) => onSelect(at(e.clientX))}>
      <svg width={width} height={H}>
        {points.length > 1 && <path className="graph-area" d={`M${points[0][0]},${H} L${line} L${points.at(-1)![0]},${H} Z`} />}
        <line className="graph-mid" x1={0} x2={width} y1={H / 2} y2={H / 2} />
        <line className="graph-now" x1={x(index)} x2={x(index)} y1={0} y2={H} />
        {hover !== null && <line className="graph-hover" x1={x(hover)} x2={x(hover)} y1={0} y2={H} />}
        {grades.map((g, i) => {
          const e = evals[i + 1];
          return e && (g === 'blunder' || g === 'mistake' || g === 'inaccuracy')
            ? <circle key={i} className={`dot-${g}`} cx={Math.max(6, Math.min(width - 6, x(i + 1)))} cy={Math.max(6, Math.min(H - 6, y(e)))} r={4.5} /> : null;
        })}
      </svg>
      {hover !== null && shown && (
        <div className="graph-tip" style={{ left: Math.max(60, Math.min(width - 60, x(hover))) }}>
          <b>{hover ? `${moves[hover - 1].before.split(' ')[5]}${moves[hover - 1].color === 'w' ? '.' : '…'} ${moves[hover - 1].san}` : t('review.start')}</b>
          <span>{shown.label ?? formatScore(shown.score)}</span>
          {hover > 0 && grades[hover - 1] && <span>{t(`review.grade.${grades[hover - 1]}`)}</span>}
        </div>
      )}
    </div>
  );
}

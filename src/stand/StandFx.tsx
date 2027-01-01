import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { PieceIcon } from '../components/ui.tsx';
import type { Color } from '../game/chess.ts';
import { useSettings } from '../lib/settings.tsx';
import { type Burst, type Script, scriptFor } from './fx.ts';
import { RATIO, spriteUrl } from './art.ts';
import { ABILITIES, ABILITY_NAME, colorOf, FX_QUICK_MS, fxLength, pieceAt, type Ply, type Stop } from './game.ts';
import { playStandSound } from './sounds.ts';
import { StandFigure } from './StandFigure.tsx';
import { cracks, drawWorld, splat, hitstop, KNIVES, knifeSpot, type Scene, shakeAt } from './worldFx.ts';

const CALM_MS = 1200;
/** Set when a device can't keep up; later effects then use fewer particles. */
let slow = false;

interface Playing { ply: Ply; script: Script; scale: number; calm: boolean; quick: boolean; id: number }

/** Plays the ability at `index` when the board steps forward onto it. */
export function useStandFx(moves: Ply[], index: number, fast: boolean) {
  const { settings } = useSettings();
  const [seen, setSeen] = useState(index);
  const [playing, setPlaying] = useState<Playing | null>(null);
  const [frame, setFrame] = useState(0);
  // Decided while rendering, so the finished position never flashes up first.
  if (seen !== index) {
    setSeen(index);
    const ply = moves[index - 1];
    const mode = settings.standFx;
    if (index === seen + 1 && ply?.ability && mode !== 'off') {
      const quick = fast || mode === 'quick';
      const full = fxLength(ply);
      const length = quick ? Math.min(FX_QUICK_MS, full) : mode === 'calm' ? Math.min(CALM_MS, full) : full;
      setPlaying({ ply, script: scriptFor(ply), scale: length / full, calm: mode === 'calm', quick, id: Date.now() });
    } else setPlaying(null);
    setFrame(0);
  }
  useEffect(() => {
    if (!playing) return;
    const { script, scale, ply } = playing;
    if (settings.sound && settings.standVolume > 0) playStandSound(ply, scale, settings.standVolume / 100);
    const timers = script.frames.map((f, i) => setTimeout(() => setFrame(i + 1), f.at * scale));
    timers.push(setTimeout(() => setPlaying(null), fxLength(ply) * scale));
    return () => timers.forEach(clearTimeout);
  }, [playing]); // eslint-disable-line react-hooks/exhaustive-deps
  const fen = !playing ? null : frame ? playing.script.frames[frame - 1].fen : playing.ply.before;
  return { playing, fen };
}

const place = (sq: string, o: Color) => {
  const [c, r] = [sq.charCodeAt(0) - 97, 8 - Number(sq[1])];
  return o === 'w' ? { col: c, row: r } : { col: 7 - c, row: 7 - r };
};
const box = (sq: string, o: Color): CSSProperties => {
  const { col, row } = place(sq, o);
  return { left: `${col * 12.5}%`, top: `${row * 12.5}%` };
};
const code = (fenLetter: string) => colorOf(fenLetter) + fenLetter.toUpperCase();

function StandFx({ fx, orientation }: { fx: Playing; orientation: Color }) {
  const { script, scale, ply, calm, quick } = fx;
  const world = ply.ability === 'ze' || ABILITIES.tw.includes(ply.ability!);
  const gold = ply.ability === 'lt' || world;
  const ms = (n: number) => `${Math.round(n * scale)}ms`;
  const span = (start: number, end: number): CSSProperties => ({ animationDelay: ms(start), animationDuration: ms(end - start) });
  const king = place(ply.king!, orientation);
  const total = fxLength(ply);
  const centre = (sq: string) => { const p = place(sq, orientation); return { x: p.col * 12.5 + 6.25, y: p.row * 12.5 + 6.25 }; };
  const [a, b] = script.link ? [centre(script.link.from), centre(script.link.to)] : [];
  return (
    <div key={fx.id} className={`fx ${gold ? 'gold' : ''} ${world ? 'world' : ''} ${calm ? 'calm' : ''} ${quick ? 'quick' : ''}`} aria-hidden="true">
      {(ply.ability === 'zw' || ply.ability === 'ze') && !calm && (
        <i className={`fx-invert ${ply.ability}`} style={{ left: `${king.col * 12.5 + 6.25}%`, top: `${king.row * 12.5 + 6.25}%`, animationDuration: ms(ply.ability === 'zw' ? 1500 : 650) }} />
      )}
      <div className="fx-dim" style={{ animationDuration: ms(total) }} />
      <div className={`fx-stand pose-${ply.ability}`} style={{
        left: `${Math.max(0, Math.min(62.5, king.col * 12.5 - 12.5))}%`, top: `${Math.max(0, king.row * 12.5 - 30)}%`, animationDuration: ms(total),
      }}><StandFigure id={world ? 'tw' : 'd4c'} gold={gold} /></div>
      <span className="fx-piece" style={{ ...box(ply.king!, orientation), animation: script.kingLeaves ? `fx-hide 1ms ${ms(script.kingLeaves)} both` : undefined }}>
        <PieceIcon code={code(pieceAt(ply.before, ply.king!)!)} />
      </span>
      {script.portals.map((p, i) => (
        <span key={i} className={`fx-portal ${p.gold ? 'sun' : ''}`} style={{ ...box(p.square, orientation), ...span(p.start, p.end) }}><i /><i /></span>
      ))}
      {script.link && a && b && (
        <svg className="fx-link" viewBox="0 0 100 100"><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} pathLength={1} style={span(script.link.start, script.link.end)} /></svg>
      )}
      {script.beam && <span className="fx-beam" style={{
        left: `${place(script.beam.square, orientation).col * 12.5 + 1.5}%`, height: `${(place(script.beam.square, orientation).row + 1) * 12.5}%`, ...span(script.beam.start, script.beam.end),
      }} />}
      {script.ghosts.map((g, i) => (
        <span key={i} className={`fx-piece ghost-${g.kind}`} style={{ ...box(g.square, orientation), ...span(g.start, g.end), ...(g.kind === 'fly' && away(ply.released?.find((r) => r.ability === 'dp' && r.square === g.square)?.king ?? ply.king!, g.square, orientation)) }}><PieceIcon code={code(g.piece)} /></span>
      ))}
      {script.flash && <span className="fx-flash" style={{ ...box(script.flash.square, orientation), ...span(script.flash.at, script.flash.at + 450) }} />}
      {world && <WorldCanvas fx={fx} orientation={orientation} />}
      <Particles bursts={script.bursts} scale={scale} orientation={orientation} few={calm || quick} />
      {ply.ability !== 'ze' && ply.ability !== 'rr' && <b className={`fx-title ${king.row > 3 ? 'top' : 'bottom'}`} style={{ animationDuration: ms(total) }}>{ABILITY_NAME[ply.ability!]}</b>}
      {!calm && !quick && !(world && ply.ability !== 'zw') && <span className={`fx-rumble ${king.col > 3 ? 'left' : 'right'}`} style={{ animationDuration: ms(total) }}><i>ゴ</i><i>ゴ</i><i>ゴ</i></span>}
    </div>
  );
}

/** Where a punched piece flies: straight on, away from the king. */
function away(king: string, square: string, o: Color): CSSProperties {
  const [k, p] = [place(king, o), place(square, o)];
  const [x, y] = [p.col - k.col, p.row - k.row];
  const n = 9 / Math.max(1, Math.abs(x), Math.abs(y));
  return { '--dx': `${x * n * 100}%`, '--dy': `${y * n * 100}%` } as CSSProperties;
}
const middle = (sq: string, o: Color) => { const p = place(sq, o); return { x: p.col + 0.5, y: p.row + 0.5 }; };

function WorldCanvas({ fx, orientation }: { fx: Playing; orientation: Color }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const g = canvas.getContext('2d');
    const size = Math.round(canvas.clientWidth * Math.min(2, window.devicePixelRatio));
    if (!g || !size) return;
    canvas.width = canvas.height = size;
    const { ply, scale, calm, quick } = fx;
    const scene: Scene = {
      ability: ply.ability!, king: middle(ply.king!, orientation), target: middle(ply.from, orientation), held: !!ply.stop,
      released: (ply.released ?? []).map((r) => ({ ability: r.ability, at: middle(r.square, orientation), king: middle(r.king ?? ply.king!, orientation) })), few: calm || quick || slow,
    };
    const board = canvas.closest<HTMLElement>('.board');
    const started = performance.now();
    let id = 0;
    const draw = (now: number) => {
      const t = (now - started) / scale;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, size, size);
      g.scale(size / 8, size / 8);
      drawWorld(g, hitstop(t, scene), scene);
      const s = shakeAt(t, scene);
      // Moves only the board itself, so nothing around it shifts.
      if (board) board.style.translate = s ? `${Math.sin(t / 9) * s * 7}px ${Math.cos(t / 7) * s * 6}px` : '';
      if (t < fxLength(ply)) id = requestAnimationFrame(draw);
    };
    id = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(id); if (board) board.style.translate = ''; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} className="fx-canvas" />;
}

const wound = (x: number, y: number) => `M${splat(x, y, 0.22).map((p) => `${p.x} ${p.y}`).join('L')}Z`;

/** Attacks hanging in stopped time. */
function Frozen({ queue, orientation }: { queue: Stop['queue']; orientation: Color }) {
  return (
    <svg className="fx-frozen" viewBox="0 0 800 800" aria-hidden="true">
      {queue.map(({ ability, square }, i) => {
        const { x, y } = middle(square, orientation);
        if (ability === 'kn') {
          return Array.from({ length: KNIVES }, (_, n) => {
            const { a, r } = knifeSpot({ x, y }, n);
            const [w, h] = [85, 85 / RATIO.knife]; // browsers round pictures smaller than one unit away
            return <image key={`${i}-${n}`} href={spriteUrl('knife')} x={-w / 2} y={-h / 2} width={w} height={h}
              transform={`translate(${(x + Math.cos(a) * r) * 100} ${(y + Math.sin(a) * r) * 100}) rotate(${(a * 180) / Math.PI + 180})`} />;
          });
        }
        const lines = cracks(x, y, ability === 'rr' ? 1.7 : 0.55, ability === 'rr' ? 8 : ability === 'dp' ? 4 : 1);
        const d = lines.map((l) => `M${l.map((p) => `${p.x} ${p.y}`).join('L')}`).join('');
        return (
          <g key={i} fill="none" strokeLinejoin="round" transform="scale(100)">
            {ability === 'dp' && <><circle cx={x} cy={y} r=".47" fill="rgba(214,30,40,.25)" /><path d={wound(x, y)} fill="#d3202c" stroke="#4d060c" strokeWidth=".03" /><circle cx={x} cy={y} r=".08" fill="#1b0406" /></>}
            <path d={d} stroke="#ffecaa" strokeWidth=".075" /><path d={d} stroke="#1b1404" strokeWidth=".035" />
            {ability === 'rr' && <image href={spriteUrl('roller')} x={x - 1.55} y={y - 0.25 - 1.55 / RATIO.roller} width="3.1" height={3.1 / RATIO.roller} opacity=".5" transform={`rotate(-3.4 ${x} ${y})`} />}
          </g>
        );
      })}
    </svg>
  );
}

/** Everything the stands add on top of the board for the position after `ply`. */
export function StandLayer({ fx, ply, orientation }: { fx: Playing | null; ply?: Ply; orientation: Color }) {
  const queue = ply?.stop?.queue ?? [];
  // The attack being prepared right now is drawn by its own effect.
  const waiting = fx && ply?.ability !== 'zw' ? queue.slice(0, -1) : queue;
  return (
    <>
      {waiting.length > 0 && <Frozen queue={waiting} orientation={orientation} />}
      {fx && <StandFx fx={fx} orientation={orientation} />}
    </>
  );
}

function Particles({ bursts, scale, orientation, few }: { bursts: Burst[]; scale: number; orientation: Color; few: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const g = canvas.getContext('2d');
    const size = canvas.clientWidth * Math.min(2, window.devicePixelRatio);
    if (!g || !size) return;
    canvas.width = canvas.height = size;
    const cell = size / 8;
    const life = 520 * Math.max(0.5, scale);
    const parts = bursts.flatMap((b) => {
      const { col, row } = place(b.square, orientation);
      return Array.from({ length: Math.ceil(b.count * (few || slow ? 0.35 : 1)) }, () => {
        const angle = Math.random() * Math.PI * 2;
        return { b, x: (col + 0.5) * cell, y: (row + 0.5) * cell, dx: Math.cos(angle), dy: Math.sin(angle), reach: cell * (0.5 + Math.random() * 0.9), r: cell * (0.025 + Math.random() * 0.045), spin: Math.random() * 6 };
      });
    });
    const started = performance.now();
    const end = Math.max(...bursts.map((b) => b.at * scale)) + life;
    let [frames, id] = [0, 0];
    const draw = (now: number) => {
      const t = now - started;
      frames++;
      g.clearRect(0, 0, size, size);
      for (const p of parts) {
        const k = (t - p.b.at * scale) / life;
        if (k < 0 || k > 1) continue;
        const ease = 1 - (1 - k) ** 3;
        const d = p.reach * (p.b.inward ? 1 - ease : ease);
        g.globalAlpha = p.b.inward ? k : 1 - k;
        g.fillStyle = p.b.color;
        g.save();
        g.translate(p.x + p.dx * d, p.y + p.dy * d);
        g.rotate(p.spin + k * 4);
        g.beginPath(); // four-pointed spark
        for (let i = 0; i < 8; i++) {
          const r = p.r * (i % 2 ? 0.7 : 2);
          g.lineTo(Math.cos((i * Math.PI) / 4) * r, Math.sin((i * Math.PI) / 4) * r);
        }
        g.fill();
        g.restore();
      }
      if (t < end) id = requestAnimationFrame(draw);
      else {
        g.clearRect(0, 0, size, size);
        slow = t / frames > 40;
      }
    };
    id = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} className="fx-canvas" />;
}

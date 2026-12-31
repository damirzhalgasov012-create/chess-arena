import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { PieceIcon } from '../components/ui.tsx';
import type { Color } from '../game/chess.ts';
import { useSettings } from '../lib/settings.tsx';
import { type Burst, type Script, scriptFor } from './fx.ts';
import { ABILITY_NAME, colorOf, FX_MS, FX_QUICK_MS, pieceAt, type Ply } from './game.ts';
import { playStandSound } from './sounds.ts';
import { StandFigure } from './StandFigure.tsx';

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
      const length = quick ? FX_QUICK_MS : mode === 'calm' ? CALM_MS : FX_MS[ply.ability];
      setPlaying({ ply, script: scriptFor(ply), scale: length / FX_MS[ply.ability], calm: mode === 'calm', quick, id: Date.now() });
    } else setPlaying(null);
    setFrame(0);
  }
  useEffect(() => {
    if (!playing) return;
    const { script, scale, ply } = playing;
    if (settings.sound && settings.standVolume > 0) playStandSound(ply.ability!, scale, settings.standVolume / 100);
    const timers = script.frames.map((f, i) => setTimeout(() => setFrame(i + 1), f.at * scale));
    timers.push(setTimeout(() => setPlaying(null), FX_MS[ply.ability!] * scale));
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

export function StandFx({ fx, orientation }: { fx: Playing; orientation: Color }) {
  const { script, scale, ply, calm, quick } = fx;
  const gold = ply.ability === 'lt';
  const ms = (n: number) => `${Math.round(n * scale)}ms`;
  const span = (start: number, end: number): CSSProperties => ({ animationDelay: ms(start), animationDuration: ms(end - start) });
  const king = place(ply.king!, orientation);
  const total = FX_MS[ply.ability!];
  const centre = (sq: string) => { const p = place(sq, orientation); return { x: p.col * 12.5 + 6.25, y: p.row * 12.5 + 6.25 }; };
  const [a, b] = script.link ? [centre(script.link.from), centre(script.link.to)] : [];
  return (
    <div key={fx.id} className={`fx ${gold ? 'gold' : ''} ${calm ? 'calm' : ''} ${quick ? 'quick' : ''}`} aria-hidden="true">
      <div className="fx-dim" style={{ animationDuration: ms(total) }} />
      <div className={`fx-stand pose-${ply.ability}`} style={{
        left: `${Math.max(0, Math.min(62.5, king.col * 12.5 - 12.5))}%`, top: `${Math.max(0, king.row * 12.5 - 30)}%`, animationDuration: ms(total),
      }}><StandFigure gold={gold} /></div>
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
        <span key={i} className={`fx-piece ghost-${g.kind}`} style={{ ...box(g.square, orientation), ...span(g.start, g.end) }}><PieceIcon code={code(g.piece)} /></span>
      ))}
      {script.flash && <span className="fx-flash" style={{ ...box(script.flash.square, orientation), ...span(script.flash.at, script.flash.at + 450) }} />}
      <Particles bursts={script.bursts} scale={scale} orientation={orientation} few={calm || quick} />
      <b className={`fx-title ${king.row > 3 ? 'top' : 'bottom'}`} style={{ animationDuration: ms(total) }}>{ABILITY_NAME[ply.ability!]}</b>
      {!calm && !quick && <span className={`fx-rumble ${king.col > 3 ? 'left' : 'right'}`} style={{ animationDuration: ms(total) }}><i>ゴ</i><i>ゴ</i><i>ゴ</i></span>}
    </div>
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

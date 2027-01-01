// The World's effects, drawn on a canvas over the board. One unit is one square; times are in ms.
import { loadSprites, sprite } from './art.ts';
import type { Ability, Attack } from './game.ts';

export interface Point { x: number; y: number }
export interface Scene {
  ability: Ability;
  king: Point;
  target: Point;
  /** Prepared in stopped time: stops just before it lands. */
  held: boolean;
  released: { ability: Attack; at: Point; king: Point }[];
  /** Fewer things on screen, no shaking or flashes. */
  few: boolean;
}

/** When things land; the script in fx.ts and the sounds follow the same times. */
export const HIT = { mb: 1900, kn: 1450, dp: 750, rr: 1050, rrEnd: 2350, ze: 700, zeRoller: 1300 };
export const BLOWS = 30;
export const KNIVES = 15;

const rnd = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const out = (k: number) => 1 - (1 - k) ** 3;
type G = CanvasRenderingContext2D;

/** Where knife `i` hangs around its victim: a full ring, or at the edge of the board a half (or quarter) ring in rows. */
export function knifeSpot(at: Point, i: number): { a: number; r: number } {
  const [dx, dy] = [at.x < 1 ? 1 : at.x > 7 ? -1 : 0, at.y < 1 ? 1 : at.y > 7 ? -1 : 0];
  if (!dx && !dy) return { a: (i / KNIVES) * Math.PI * 2 + 0.2, r: 0.92 };
  const rows = dx && dy ? 3 : 2;
  const width = dx && dy ? Math.PI / 2 : Math.PI;
  return { a: Math.atan2(dy, dx) + ((i + 0.5) / KNIVES - 0.5) * width, r: 0.92 + (i % rows) * 0.62 };
}

function star(g: G, x: number, y: number, r: number, alpha: number, color = '#fff6d8', seed = 0) {
  if (alpha <= 0) return;
  g.save();
  g.globalAlpha = alpha;
  g.fillStyle = color;
  g.strokeStyle = '#e5b94c';
  g.lineWidth = 0.025;
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    const d = i % 2 ? r * 0.42 : r * (0.75 + rnd(seed + i) * 0.5);
    const a = (i / 16) * Math.PI * 2 + seed;
    g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
}

function shout(g: G, text: string, x: number, y: number, size: number, alpha: number, tilt: number, [fill, edge] = ['#ffd95e', '#1b1404']) {
  if (alpha <= 0) return;
  g.save();
  g.globalAlpha = Math.min(1, alpha);
  g.translate(Math.max(1.5, Math.min(6.5, x)), Math.max(0.4, Math.min(7.7, y)));
  g.rotate(tilt);
  g.font = `italic 900 ${size}px "Arial Black", Impact, system-ui, sans-serif`;
  g.textAlign = 'center';
  g.lineJoin = 'round';
  g.lineWidth = size * 0.22;
  g.strokeStyle = edge;
  g.strokeText(text, 0, 0);
  g.fillStyle = fill;
  g.fillText(text, 0, 0);
  g.restore();
}

/** Outline of an ink-like splash. */
export const splat = (x: number, y: number, r: number): Point[] => Array.from({ length: 22 }, (_, i) => {
  const d = r * (i % 2 ? 0.5 : 0.75 + rnd(i + 3) * 0.6);
  return { x: x + Math.cos((i / 11) * Math.PI) * d, y: y + Math.sin((i / 11) * Math.PI) * d };
});
/** Anime-style red spray, thrown out along the blow. */
function spray(g: G, t: number, at: Point, angle: number, few: boolean) {
  const k = t / 520;
  if (k <= 0 || k >= 1) return;
  g.save();
  g.globalAlpha = Math.min(1, (1 - k) * 1.6);
  g.fillStyle = '#d3202c';
  g.beginPath();
  for (const p of splat(at.x, at.y, 0.3 + 0.35 * out(k))) g.lineTo(p.x, p.y);
  g.fill();
  for (let i = 0; i < (few ? 8 : 26); i++) {
    const a = angle + (rnd(i) - 0.5) * 1.5;
    const d = (0.5 + rnd(i + 40) * 2.4) * out(k);
    g.save();
    g.translate(at.x + Math.cos(a) * d, at.y + Math.sin(a) * d + k * k * 0.5);
    g.rotate(a);
    g.beginPath();
    g.ellipse(0, 0, 0.05 + rnd(i + 80) * 0.13, 0.03 + rnd(i + 90) * 0.04, 0, 0, 7);
    g.fill();
    g.restore();
  }
  g.restore();
}

/** A storm of fists from direction `angle`, landing around (x, y). */
function barrage(g: G, t: number, s: { start: number; gap: number; count: number; x: number; y: number; angle: number; spread: number; width: number; few: boolean }) {
  const life = 150;
  const [cos, sin] = [Math.cos(s.angle), Math.sin(s.angle)];
  for (let i = 0; i < s.count; i++) {
    if (s.few && i % 3) continue;
    const k = (t - s.start - i * s.gap) / life;
    if (k < 0 || k > 2.4) continue;
    const side = (rnd(i) - 0.5) * s.spread;
    const depth = (rnd(i + 50) - 0.5) * s.spread * 0.5;
    const [tx, ty] = [s.x - sin * side + cos * depth, s.y + cos * side + sin * depth];
    if (k < 1.25) {
      const p = clamp(k);
      const far = mix(1.9, 0.38, p * p);
      const [x, y] = [tx - cos * far, ty - sin * far];
      const trail = g.createLinearGradient(tx - cos * 2.2, ty - sin * 2.2, x, y);
      trail.addColorStop(0, 'rgba(229,185,76,0)');
      trail.addColorStop(1, 'rgba(255,236,170,.75)');
      g.strokeStyle = trail;
      g.lineWidth = s.width * 0.5;
      g.beginPath();
      g.moveTo(tx - cos * 2.2, ty - sin * 2.2);
      g.lineTo(x, y);
      g.stroke();
      sprite(g, 'fist', x, y, s.width, s.angle, k > 1 ? 1 - (k - 1) * 4 : 0.6 + p * 0.4, cos < 0);
    }
    if (k > 0.95) star(g, tx, ty, 0.16 + (k - 0.95) * 0.2, clamp(1.6 - (k - 0.8)), '#fff6d8', i);
    if (i % 6 === 2) shout(g, 'MUDA!', s.x + (rnd(i + 9) - 0.5) * 3.4, s.y + (rnd(i + 19) - 0.5) * 2.6 - 0.3, 0.42 + rnd(i) * 0.25, 2.2 - k, (rnd(i + 5) - 0.5) * 0.6);
  }
}

export function cracks(x: number, y: number, r: number, seed: number): Point[][] {
  return Array.from({ length: 9 }, (_, i) => {
    let a = (i / 9) * Math.PI * 2 + rnd(seed + i) * 0.5;
    const line = [{ x, y }];
    for (let j = 1; j <= 3; j++) {
      a += (rnd(seed + i * 7 + j) - 0.5) * 0.9;
      const last = line[line.length - 1];
      const d = (r / 3) * (0.7 + rnd(seed + i + j * 13) * 0.6);
      line.push({ x: last.x + Math.cos(a) * d, y: last.y + Math.sin(a) * d });
    }
    return line;
  });
}
function crackLines(g: G, x: number, y: number, r: number, alpha: number, seed = 1) {
  if (alpha <= 0) return;
  g.save();
  g.globalAlpha = alpha;
  g.lineJoin = 'round';
  for (const [color, width] of [['rgba(255,236,170,.9)', 0.075], ['#1b1404', 0.035]] as const) {
    g.strokeStyle = color;
    g.lineWidth = width;
    for (const line of cracks(x, y, r, seed)) {
      g.beginPath();
      line.forEach((p) => g.lineTo(p.x, p.y));
      g.stroke();
    }
  }
  g.restore();
}

function dust(g: G, t: number, x: number, y: number, r: number, life: number, few: boolean) {
  const k = t / life;
  if (k < 0 || k > 1) return;
  for (let i = 0; i < (few ? 8 : 26); i++) {
    const a = rnd(i) * Math.PI * 2;
    const d = r * (0.5 + rnd(i + 30)) * out(k);
    g.globalAlpha = (1 - k) * 0.55;
    g.fillStyle = i % 3 ? '#b9ab90' : '#e8dcc0';
    g.beginPath();
    g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.7 - k * 0.3, 0.18 + rnd(i + 60) * 0.3 + k * 0.2, 0, 7);
    g.fill();
  }
  g.globalAlpha = 1;
}
function ring(g: G, x: number, y: number, r: number, width: number, color: string, alpha: number) {
  if (alpha <= 0 || r <= 0) return;
  g.save();
  g.globalAlpha = alpha;
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.stroke();
  g.restore();
}
function clockFace(g: G, p: Point, r: number, alpha: number, hand: number) {
  if (alpha <= 0) return;
  ring(g, p.x, p.y, r, 0.07, '#e5b94c', alpha);
  ring(g, p.x, p.y, r * 0.88, 0.02, '#fff6d8', alpha);
  g.save();
  g.globalAlpha = alpha;
  g.translate(p.x, p.y);
  g.strokeStyle = '#fff6d8';
  g.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    g.lineWidth = i % 3 ? 0.03 : 0.07;
    g.beginPath();
    g.moveTo(0, -r * 0.84);
    g.lineTo(0, -r * (i % 3 ? 0.76 : 0.68));
    g.stroke();
    g.rotate(Math.PI / 6);
  }
  for (const [turn, length, width] of [[hand, 0.66, 0.06], [hand / 12 + 1, 0.42, 0.1]]) {
    g.save();
    g.rotate(turn);
    g.lineWidth = width;
    g.strokeStyle = '#ffd95e';
    g.beginPath();
    g.moveTo(0, r * 0.1);
    g.lineTo(0, -r * length);
    g.stroke();
    g.restore();
  }
  g.restore();
}

function roller(g: G, t: number, at: Point, land: number, alpha = 1) {
  const k = clamp((t - land + 650) / 650);
  if (k <= 0) return;
  const y = mix(at.y - 9, at.y - 0.25, k ** 3); // easeInCubic: slow, then all at once
  g.fillStyle = `rgba(0,0,0,${0.35 * k * alpha})`;
  g.beginPath();
  g.ellipse(at.x, at.y + 1, 1.5 * k, 0.4 * k, 0, 0, 7);
  g.fill();
  if (k < 1) {
    g.strokeStyle = 'rgba(255,246,216,.6)';
    g.lineWidth = 0.05;
    for (let i = 0; i < 9; i++) {
      const x = at.x - 1.4 + i * 0.35;
      g.beginPath();
      g.moveTo(x, y - 1.4 - rnd(i) * 1.2);
      g.lineTo(x, y - 3 - rnd(i + 4) * 2);
      g.stroke();
    }
  }
  const jolt = t > land ? Math.sin(t / 14) * 0.03 : 0;
  sprite(g, 'roller', at.x + jolt, y, 3.1, k < 1 ? -0.18 * (1 - k) - 0.06 : -0.06, alpha);
}

/** Draws the moment `t` of a scene. */
export function drawWorld(g: G, t: number, s: Scene) {
  loadSprites();
  const { king, target, few, held } = s;
  const angle = Math.atan2(target.y - king.y, target.x - king.x);
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];

  if (s.ability === 'zw') {
    clockFace(g, king, mix(0.4, 1.9, out(clamp((t - 150) / 500))), clamp(t / 200) * clamp((1750 - t) / 400), 9 * out(clamp((t - 150) / 1100)));
    for (let i = 0; i < 3; i++) {
      const k = (t - 350 - i * 130) / 700;
      ring(g, king.x, king.y, k * 9, 0.09, i % 2 ? '#fff6d8' : '#e5b94c', k > 0 && k < 1 ? 1 - k : 0);
    }
  }
  if (s.ability === 'mb') {
    barrage(g, t, { start: 350, gap: held ? 24 : 44, count: BLOWS, x: target.x, y: target.y, angle, spread: 0.95, width: 0.8, few });
    if (held) crackLines(g, target.x, target.y, 0.5, clamp((t - 700) / 300));
    else {
      const k = (t - HIT.mb + 130) / 130; // the last blow is the big one
      if (k > 0 && k < 2) sprite(g, 'fist', target.x - cos * mix(2.2, 0.5, clamp(k)), target.y - sin * mix(2.2, 0.5, clamp(k)), 1.5, angle, 2 - k, cos < 0);
      star(g, target.x, target.y, 0.4 + clamp((t - HIT.mb) / 200), t > HIT.mb ? 1 - (t - HIT.mb) / 260 : 0, '#fff', 3);
    }
  }
  if (s.ability === 'kn') {
    for (let i = 0; i < KNIVES; i++) {
      const start = 280 + i * (held ? 28 : 55);
      const fan = (i - (KNIVES - 1) / 2) / KNIVES;
      const from = { x: king.x + cos * 0.35 - sin * fan * 1.8, y: king.y + sin * 0.35 + cos * fan * 1.8 };
      const { a, r } = knifeSpot(target, i);
      const to = held ? { x: target.x + Math.cos(a) * r, y: target.y + Math.sin(a) * r } : { x: target.x - cos * 0.3 - sin * fan * 0.5, y: target.y - sin * 0.3 + cos * fan * 0.5 };
      const k = (t - start) / 260;
      if (t < 120 || k > 5) continue;
      const p = held ? out(clamp(k)) : clamp(k);
      const [x, y] = [mix(from.x, to.x, p), mix(from.y, to.y, p)];
      const flight = Math.atan2(to.y - from.y, to.x - from.x);
      if (k > 0 && k < 1) {
        g.strokeStyle = 'rgba(235,242,250,.65)';
        g.lineWidth = 0.04;
        g.beginPath();
        g.moveTo(x - Math.cos(flight) * 1.1, y - Math.sin(flight) * 1.1);
        g.lineTo(x, y);
        g.stroke();
      }
      // In stopped time each knife turns to face its victim as it hangs there.
      const turn = held && k > 0.6 ? mix(flight, nearest(flight, a + Math.PI), clamp((k - 0.6) / 0.6)) : flight;
      sprite(g, 'knife', x, y, 0.85, turn, k < 0 ? clamp((t - 120) / 150) : t > HIT.kn && !held ? 1 - (t - HIT.kn) / 200 : 1);
      if (!held && k > 0.95 && k < 2) star(g, to.x + cos * 0.3, to.y + sin * 0.3, 0.12 + (k - 0.95) * 0.12, 2 - k, '#fff', i);
    }
    if (!held) star(g, target.x, target.y, 0.3 + clamp((t - HIT.kn) / 250) * 0.6, t > HIT.kn ? 1 - (t - HIT.kn) / 300 : 0, '#eef3f8', 5);
  }
  if (s.ability === 'dp') {
    const land = held ? 550 : HIT.dp;
    const back = clamp((t - 200) / 300);
    const strike = clamp((t - land + 110) / 110);
    const start = -0.9 - 0.5 * back;
    const d = mix(start, Math.hypot(target.x - king.x, target.y - king.y) - 0.5, strike ** 2);
    if (t > 150) sprite(g, 'fist', king.x + cos * d, king.y + sin * d, 1.35, angle, clamp((t - 150) / 120) * clamp((land + 520 - t) / 250), cos < 0);
    if (strike > 0 && strike < 1) ring(g, king.x + cos * d, king.y + sin * d, 0.7, 0.06, '#ffd95e', 1 - strike);
    spray(g, t - land, target, angle, few);
    const k = (t - land) / 330;
    if (k > 0 && k < 1) {
      star(g, target.x, target.y, 0.6 + k * 0.7, 1 - k, '#ff5a4d', 2);
      ring(g, target.x, target.y, 0.3 + k * 1.6, 0.14 * (1 - k), '#fff', 1 - k);
    }
    if (held) crackLines(g, target.x, target.y, 0.55, clamp((t - land) / 120), 4);
  }
  if (s.ability === 'rr') {
    if (held) {
      crackLines(g, target.x, target.y, 1.7, clamp((t - HIT.rr) / 150), 8);
      roller(g, t, target, HIT.rr, t < HIT.rr + 250 ? 1 : mix(1, 0.5, clamp((t - HIT.rr - 250) / 250)));
    } else {
      crackLines(g, target.x, target.y, 1.8, clamp((t - HIT.rr) / 120) * clamp((2950 - t) / 300), 8);
      roller(g, t, target, HIT.rr, clamp((HIT.rrEnd + 150 - t) / 150));
      barrage(g, t, { start: 1200, gap: 36, count: 28, x: target.x, y: target.y - 0.7, angle: Math.PI / 2, spread: 2.6, width: 0.85, few });
      explosion(g, t - HIT.rrEnd, target, few);
    }
    dust(g, t - HIT.rr, target.x, target.y + 0.6, 1.9, 900, few);
    // Manga sound effects, white on pink, on both sides of the impact.
    for (const [i, text] of ['ドグッ', 'ドドド'].entries()) {
      const k = (t - HIT.rr - i * 110) / 850;
      if (k > 0 && k < 1) shout(g, text, target.x + (i ? 1.9 : -1.9), target.y + (i ? 1.3 : -1.5), 0.75 + 0.35 * out(clamp(k * 5)), 3 - k * 3, i ? 0.16 : -0.2, ['#fff', '#e8418f']);
    }
    if (t > 350 && t < 2600) shout(g, 'ROAD ROLLER DA!', 4, target.y > 4 ? 1.3 : 6.9, 0.72, clamp((t - 350) / 150) * clamp(((held ? 1700 : 2600) - t) / 200), -0.06);
  }
  if (s.ability === 'ze') {
    const k = t / 650;
    ring(g, king.x, king.y, (1 - k) * 9, 0.12, '#ffd95e', k < 1 ? k : 0);
    clockFace(g, king, 1.5, clamp(t / 120) * clamp((800 - t) / 250), -7 * (1 - clamp(t / 600)));
    s.released.forEach((r, n) => {
      const { x, y } = r.at;
      const a = Math.atan2(y - r.king.y, x - r.king.x);
      if (r.ability === 'kn') {
        for (let i = 0; i < KNIVES; i++) {
          const { a: b, r: far } = knifeSpot(r.at, i);
          const d = mix(far, 0.3, clamp((t - HIT.ze + 130) / 130) ** 2);
          sprite(g, 'knife', x + Math.cos(b) * d, y + Math.sin(b) * d, 0.85, b + Math.PI, 1 - clamp((t - HIT.ze - 80) / 200));
        }
      }
      if (r.ability === 'dp') spray(g, t - HIT.ze, r.at, a, few);
      if (r.ability === 'mb') barrage(g, t, { start: 420, gap: 18, count: 18, x, y, angle: a, spread: 0.9, width: 0.8, few });
      if (r.ability === 'rr') {
        crackLines(g, x, y, 1.8, clamp((1950 - t) / 300), 8);
        roller(g, 5000, r.at, 0, 0.5 + 0.5 * clamp(t / 200) - clamp((t - HIT.zeRoller) / 150));
        barrage(g, t, { start: 480, gap: 30, count: 24, x, y: y - 0.7, angle: Math.PI / 2, spread: 2.6, width: 0.85, few });
        explosion(g, t - HIT.zeRoller, r.at, few);
      } else {
        const z = (t - HIT.ze) / 320;
        if (z > 0 && z < 1) star(g, x, y, 0.4 + z * 0.7, 1 - z, r.ability === 'dp' ? '#ff5a4d' : '#fff', n);
      }
    });
  }
}
const nearest = (a: number, b: number) => b + Math.round((a - b) / (Math.PI * 2)) * Math.PI * 2;

function explosion(g: G, t: number, p: Point, few: boolean) {
  const k = t / 520;
  if (k < 0 || k > 1) return;
  for (const [i, color] of ['#e0702c', '#ffb53d', '#fff3c4'].entries()) {
    star(g, p.x, p.y, (2.3 - i * 0.6) * out(k), (1 - k) * 0.95, color, 11 + i);
  }
  ring(g, p.x, p.y, 0.5 + 2.6 * out(k), 0.2 * (1 - k), '#fff', 1 - k);
  dust(g, t, p.x, p.y, 2.2, 520, few);
}

/** How far the board is thrown about at this moment, 0–1. */
export function shakeAt(t: number, s: Scene): number {
  const bump = (at: number, len: number) => (t > at && t < at + len ? 1 - (t - at) / len : 0);
  if (s.few) return 0;
  if (s.ability === 'mb') return t > 420 && t < (s.held ? 1150 : HIT.mb) ? 0.3 : s.held ? 0 : bump(HIT.mb, 250);
  if (s.ability === 'kn') return s.held ? 0 : bump(HIT.kn, 200) * 0.5;
  if (s.ability === 'dp') return bump((s.held ? 550 : HIT.dp) + 100, 260) * 0.8;
  if (s.ability === 'rr') return Math.max(bump(HIT.rr + 100, 400), s.held ? 0 : t > 1300 && t < HIT.rrEnd ? 0.35 : bump(HIT.rrEnd, 400));
  if (s.ability === 'ze' && s.released.length) return Math.max(bump(HIT.ze, 300), s.released.some((r) => r.ability === 'rr') ? bump(HIT.zeRoller, 400) : 0);
  return 0;
}
/** Hitstop: for a tenth of a second after a heavy blow the picture freezes. */
export function hitstop(t: number, s: Scene): number {
  const at = s.ability === 'dp' ? (s.held ? 550 : HIT.dp) + 40 : s.ability === 'rr' ? HIT.rr + 10 : 0;
  return at && !s.few && t > at && t < at + 100 ? at : t;
}

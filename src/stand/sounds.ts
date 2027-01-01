// Original sounds for the abilities, built from oscillators and filtered noise.
import { audio } from '../lib/sounds.ts';
import { RECORDINGS } from './art.ts';
import type { Ply } from './game.ts';
import { BLOWS, HIT, KNIVES } from './worldFx.ts';

type Env = { at: number; len: number; gain: number };

export function playTick(second: number, volume: number) {
  try {
    const { c, out } = audio();
    const t = c.currentTime + 0.01;
    for (const [at, f] of [[0, second % 2 ? 2100 : 1700], [0.04, 900]]) {
      const g = new GainNode(c, { gain: 0 });
      g.gain.setValueAtTime(0.16 * volume, t + at);
      g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.05);
      const o = new OscillatorNode(c, { type: 'square', frequency: f });
      o.connect(g).connect(out);
      o.start(t + at);
      o.stop(t + at + 0.06);
    }
  } catch { /* Audio is optional. */ }
}

export function playStandSound(ply: Ply, scale: number, volume: number) {
  const ability = ply.ability!;
  const file = RECORDINGS[ability as 'zw'];
  if (file) {
    const recording = new Audio(`${import.meta.env.BASE_URL}stand/${file}`);
    recording.volume = volume;
    void recording.play().catch(() => {});
    return;
  }
  const held = !!ply.stop;
  try {
    const { c, out } = audio();
    const start = c.currentTime + 0.02;
    const bus = new GainNode(c, { gain: volume });
    // A short echo gives every ability the same sense of space.
    const echo = new DelayNode(c, { delayTime: 0.13 * scale + 0.03 });
    const back = new GainNode(c, { gain: 0.28 });
    bus.connect(out);
    bus.connect(echo).connect(back).connect(echo);
    back.connect(out);

    const envelope = ({ at, len, gain }: Env, swell: boolean) => {
      const g = new GainNode(c, { gain: 0 });
      const [t, l] = [start + (at / 1000) * scale, (len / 1000) * scale];
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + l * (swell ? 0.75 : 0.04));
      g.gain.exponentialRampToValueAtTime(0.0001, t + l);
      g.connect(bus);
      return { g, t, l };
    };
    const tone = (type: OscillatorType, from: number, to: number, env: Env, swell = false) => {
      const { g, t, l } = envelope(env, swell);
      const o = new OscillatorNode(c, { type, frequency: from });
      o.frequency.setValueAtTime(from, t);
      o.frequency.exponentialRampToValueAtTime(to, t + l);
      o.connect(g);
      o.start(t);
      o.stop(t + l);
    };
    const wind = (from: number, to: number, env: Env, q = 2, swell = false) => {
      const { g, t, l } = envelope(env, swell);
      const buffer = c.createBuffer(1, Math.ceil(c.sampleRate * l), c.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const f = new BiquadFilterNode(c, { type: 'bandpass', frequency: from, Q: q });
      f.frequency.setValueAtTime(from, t);
      f.frequency.exponentialRampToValueAtTime(to, t + l);
      const n = new AudioBufferSourceNode(c, { buffer });
      n.connect(f).connect(g);
      n.start(t);
    };

    // A blow: a low punch, a slap of noise and a little grit.
    const punch = (at: number, gain: number, low = 60, len = 160) => {
      tone('sine', low * 3.2, low * 0.7, { at, len, gain });
      tone('square', low * 1.6, low * 0.6, { at, len: len * 0.6, gain: gain * 0.12 });
      wind(1400, 300, { at, len: len * 0.55, gain: gain * 0.9 }, 0.8);
    };
    const storm = (at: number, gap: number, count: number) => {
      for (let i = 0; i < count; i++) punch(at + i * gap, 0.26 + (i % 3 ? 0 : 0.12), 55 + ((i * 37) % 30), 75);
    };
    const clang = (at: number, gain: number, f = 1900) => [1, 1.51, 2.37].forEach((k) => tone('triangle', f * k, f * k * 0.985, { at, len: 260, gain: gain / k }));
    const crash = (at: number, gain: number) => {
      punch(at, gain, 42, 620);
      wind(900, 90, { at, len: 750, gain: gain * 1.2 }, 0.5);
      [211, 317, 463].forEach((f) => tone('square', f, f * 0.96, { at, len: 420, gain: gain * 0.06 }));
    };

    if (ability === 'zw') {
      tone('sawtooth', 420, 28, { at: 120, len: 1300, gain: 0.2 });
      tone('sine', 190, 26, { at: 150, len: 1500, gain: 0.95 });
      wind(5200, 110, { at: 100, len: 1200, gain: 0.7 }, 1.2);
      // The clock runs down and stops.
      [900, 1080, 1300, 1580].forEach((at) => tone('square', 1900, 1700, { at, len: 45, gain: 0.09 }));
    } else if (ability === 'mb') {
      wind(400, 2400, { at: 100, len: 300, gain: 0.35 }, 1.5, true);
      storm(480, held ? 24 : 44, BLOWS);
      if (!held) crash(HIT.mb, 0.85);
    } else if (ability === 'kn') {
      for (let i = 0; i < KNIVES; i++) {
        const at = 280 + i * (held ? 28 : 55);
        wind(5200 + (i % 4) * 500, 2600, { at, len: 200, gain: 0.22 }, 9);
        if (!held) clang(at + 245, 0.07, 1700 + ((i * 53) % 9) * 90);
      }
      if (held) clang(850, 0.05, 2600);
      else { clang(HIT.kn, 0.16, 1500); punch(HIT.kn, 0.5); }
    } else if (ability === 'dp') {
      const land = held ? 550 : HIT.dp;
      wind(300, 1800, { at: land - 330, len: 330, gain: 0.45 }, 2, true);
      punch(land, 0.95, 48, 380);
      if (!held) wind(1600, 260, { at: land + 110, len: 620, gain: 0.35 }, 3);
    } else if (ability === 'rr') {
      tone('sine', 1500, 240, { at: 350, len: 700, gain: 0.14 }, true);
      wind(3200, 500, { at: 350, len: 700, gain: 0.4 }, 4, true);
      crash(HIT.rr, 0.95);
      clang(HIT.rr + 20, 0.14, 420);
      if (!held) { storm(1330, 36, 28); crash(HIT.rrEnd, 1); }
    } else if (ability === 'ze') {
      tone('sine', 40, 230, { at: 0, len: 520, gain: 0.4 }, true);
      wind(200, 4200, { at: 0, len: 520, gain: 0.4 }, 1.2, true);
      [392, 587, 784, 1175].forEach((f) => tone('triangle', f, f, { at: 480, len: 800, gain: 0.07 }));
      const waiting = (ply.released ?? []).map((r) => r.ability);
      if (waiting.includes('mb')) storm(450, 18, 14);
      if (waiting.includes('kn')) [0, 25, 50, 80].forEach((d, i) => clang(HIT.ze + d, 0.12, 1500 + i * 240));
      if (waiting.length) punch(HIT.ze, 0.85, 50, 340);
      if (waiting.includes('rr')) { storm(760, 30, 16); crash(HIT.zeRoller, 1); }
    } else if (ability === 'bw') {
      tone('triangle', 110, 440, { at: 100, len: 1050, gain: 0.16 }, true);
      tone('sine', 90, 55, { at: 250, len: 220, gain: 0.6 });
      wind(500, 2200, { at: 650, len: 500, gain: 0.5 }, 3, true);
      tone('sine', 1400, 700, { at: 1300, len: 650, gain: 0.1 });
    } else if (ability === 'ps') {
      tone('sawtooth', 80, 160, { at: 250, len: 500, gain: 0.08 }, true);
      // The second voice enters slightly late and slightly sharp: a double.
      tone('triangle', 523, 784, { at: 700, len: 650, gain: 0.16 });
      tone('triangle', 527, 790, { at: 800, len: 650, gain: 0.16 });
      tone('sine', 1046, 1046, { at: 1100, len: 400, gain: 0.08 });
      tone('sine', 110, 60, { at: 1500, len: 350, gain: 0.45 });
    } else if (ability === 'de') {
      tone('sawtooth', 900, 160, { at: 500, len: 420, gain: 0.07 }, true);
      tone('square', 55, 130, { at: 850, len: 500, gain: 0.1 }, true);
      tone('sine', 150, 34, { at: 1350, len: 480, gain: 0.95 });
      wind(2600, 200, { at: 1350, len: 380, gain: 1.1 }, 0.7);
    } else if (ability === 'nv') {
      tone('sine', 98, 65, { at: 0, len: 600, gain: 0.5 });
      [262, 330, 392, 523].forEach((f, i) => tone('triangle', f, f * 1.01, { at: 400 + i * 230, len: 900, gain: 0.1 }));
      wind(1800, 400, { at: 1150, len: 350, gain: 0.3 });
      tone('sine', 523, 1046, { at: 1500, len: 600, gain: 0.12 });
    } else {
      tone('sine', 131, 98, { at: 0, len: 500, gain: 0.5 });
      [1568, 2093, 2637, 3136].forEach((f, i) => tone('sine', f, f, { at: 250 + i * 140, len: 1100, gain: 0.06 }));
      [392, 494, 587].forEach((f) => tone('triangle', f, f * 1.5, { at: 1000, len: 800, gain: 0.07 }, true));
      wind(700, 5200, { at: 1100, len: 700, gain: 0.35 }, 4, true);
      tone('sine', 190, 40, { at: 1800, len: 450, gain: 0.8 });
      wind(3500, 900, { at: 1800, len: 400, gain: 0.5 }, 1);
    }
    setTimeout(() => { bus.disconnect(); back.disconnect(); }, 5000);
  } catch {
    // Audio is optional; never let it break a move.
  }
}

// Original sounds for the abilities, built from oscillators and filtered noise.
import { audio } from '../lib/sounds.ts';
import type { Ability } from './game.ts';

type Env = { at: number; len: number; gain: number };

export function playStandSound(ability: Ability, scale: number, volume: number) {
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

    if (ability === 'bw') {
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

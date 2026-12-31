// Short synthesized sounds, so there are no audio files to load or license.

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let volume = 1;

export function setVolume(v: number) {
  volume = v;
  if (master) master.gain.value = v;
}
/** The shared audio context, and the node everything plays into. */
export function audio() {
  ctx ??= new AudioContext();
  if (!master) {
    master = new GainNode(ctx, { gain: volume });
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return { c: ctx, out: master };
}

function knock(at: number, freq: number, gain: number, length = 0.07) {
  const c = ctx!;
  const buffer = c.createBuffer(1, c.sampleRate * length, c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 4;
  const noise = new AudioBufferSourceNode(c, { buffer });
  const filter = new BiquadFilterNode(c, { type: 'bandpass', frequency: freq, Q: 1.4 });
  const level = new GainNode(c, { gain });
  noise.connect(filter).connect(level).connect(master!);
  noise.start(at);
}

function tone(at: number, freq: number, gain: number, length: number) {
  const c = ctx!;
  const osc = new OscillatorNode(c, { type: 'triangle', frequency: freq });
  const level = new GainNode(c, { gain: 0 });
  level.gain.setValueAtTime(gain, at);
  level.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(level).connect(master!);
  osc.start(at);
  osc.stop(at + length);
}

export type Sound = 'move' | 'capture' | 'check' | 'end';

export function playSound(sound: Sound) {
  try {
    const t = audio().c.currentTime + 0.01;
    if (sound === 'move') knock(t, 700, 1.6);
    if (sound === 'capture') { knock(t, 1500, 1.8, 0.05); knock(t + 0.05, 800, 1.8, 0.09); }
    if (sound === 'check') { knock(t, 900, 1.4); tone(t + 0.02, 740, 0.12, 0.16); tone(t + 0.1, 988, 0.12, 0.22); }
    if (sound === 'end') [523, 659, 784].forEach((f, i) => tone(t + i * 0.12, f, 0.12, 0.45));
  } catch {
    // Audio is optional; never let it break a move.
  }
}

export const soundFor = (m: { san: string; captured?: string }): Sound => (/[+#]/.test(m.san) ? 'check' : m.captured ? 'capture' : 'move');

import { randomFrom, scoreOf, type Note, type TrackId } from '../core/music.js';

/**
 * Turns the notes of a track into a loop of sound, on this device and only once: afterwards it just repeats, so it
 * costs almost nothing. It starts with the last seconds of the loop and then plays it whole, keeping only the whole
 * one: the echoes of the end already sound over the beginning, and that is why the joint cannot be heard.
 */

/** Soft music has no use for more. */
const RATE = 24000;
/** Longer than any note and its echo. */
const LEAD = 12;
/** The same loudness for every track, and never near the limit. */
const LOUDNESS = 0.07;
const PEAK = 0.6;

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

function envelope(ctx: BaseAudioContext, at: number, attack: number, level: number, end: number, release: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(level, at + attack);
  g.gain.setTargetAtTime(0, Math.max(at + attack, end), release);
  return g;
}

function tone(ctx: BaseAudioContext, type: OscillatorType, f: number, at: number, end: number, out: AudioNode, detune = 0): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = f;
  o.detune.value = detune;
  o.connect(out);
  o.start(at);
  o.stop(end);
  return o;
}

function play(ctx: BaseAudioContext, n: Note, at: number, out: AudioNode): void {
  const f = hz(n.midi);
  switch (n.voice) {
    case 'pad': {
      const g = envelope(ctx, at, 1.4, n.gain * 0.09, at + n.dur, 0.9);
      const soft = ctx.createBiquadFilter();
      soft.type = 'lowpass';
      soft.frequency.value = 900;
      soft.connect(g).connect(out);
      for (const d of [-7, 6]) tone(ctx, 'triangle', f, at, at + n.dur + 5, soft, d);
      return;
    }
    case 'bass': {
      const g = envelope(ctx, at, 0.12, n.gain * 0.2, at + n.dur * 0.6, 0.6);
      g.connect(out);
      tone(ctx, 'sine', f, at, at + n.dur + 3, g);
      return;
    }
    case 'pluck':
      // Fundamental and two softer, shorter partials: a thumb piano, a lute from afar.
      for (const [k, level, fade] of [[1, 0.2, 0.7], [2, 0.05, 0.35], [3, 0.018, 0.15]] as const) {
        const g = envelope(ctx, at, 0.008, n.gain * level, at, fade);
        g.connect(out);
        tone(ctx, 'sine', f * k, at, at + fade * 8, g);
      }
      return;
    case 'bell':
      for (const [k, level, fade] of [[1, 0.15, 1.1], [2, 0.03, 0.6], [4.1, 0.012, 0.18]] as const) {
        const g = envelope(ctx, at, 0.006, n.gain * level, at, fade);
        g.connect(out);
        tone(ctx, 'sine', f * k, at, at + fade * 8, g);
      }
      return;
    case 'keys': {
      const g = envelope(ctx, at, 0.012, n.gain * 0.13, at, 1.3);
      g.connect(out);
      const body = tone(ctx, 'sine', f, at, at + 9, g);
      // A little brightness at the start, like a hammer on a tine.
      const bright = envelope(ctx, at, 0.004, f * 0.9, at, 0.25);
      bright.connect(body.frequency);
      tone(ctx, 'sine', f, at, at + 3, bright);
    }
  }
}

/** Brown-ish noise as long as the loop, with its end melted into its beginning. */
function noise(ctx: BaseAudioContext, frames: number, seed: number): AudioBuffer {
  const buffer = ctx.createBuffer(2, frames, ctx.sampleRate);
  const melt = Math.round(ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const random = randomFrom(seed + c);
    const raw = new Float32Array(frames + melt);
    let last = 0;
    for (let i = 0; i < raw.length; i++) {
      last = last * 0.96 + (random() * 2 - 1) * 0.1;
      raw[i] = last;
    }
    const data = buffer.getChannelData(c);
    data.set(raw.subarray(0, frames));
    for (let i = 0; i < melt; i++) {
      const k = i / melt;
      data[i] = raw[i]! * Math.sqrt(k) + raw[frames + i]! * Math.sqrt(1 - k);
    }
  }
  return buffer;
}

/** A quiet room: noise that fades away. */
function room(ctx: BaseAudioContext): AudioBuffer {
  const frames = Math.round(ctx.sampleRate * 2.6);
  const buffer = ctx.createBuffer(2, frames, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const random = randomFrom(900 + c);
    const data = buffer.getChannelData(c);
    let soft = 0;
    for (let i = 0; i < frames; i++) {
      soft += (random() * 2 - 1 - soft) * 0.35;
      data[i] = soft * (1 - i / frames) ** 3;
    }
  }
  return buffer;
}

export async function renderLoop(id: TrackId): Promise<AudioBuffer> {
  const score = scoreOf(id);
  const frames = Math.round(score.length * RATE);
  const length = frames / RATE;
  const lead = LEAD * RATE;
  const ctx = new OfflineAudioContext(2, lead + frames, RATE);

  const mix = ctx.createGain();
  mix.connect(ctx.destination);
  const echo = ctx.createConvolver();
  echo.buffer = room(ctx);
  const wet = ctx.createGain();
  wet.gain.value = 0.35;
  mix.connect(echo).connect(wet).connect(ctx.destination);
  for (const n of score.notes) {
    const before = LEAD + n.at - length;
    if (before >= 0) play(ctx, n, before, mix);
    play(ctx, n, LEAD + n.at, mix);
  }

  if (score.noise) {
    const { kind, gain, swells } = score.noise;
    const source = ctx.createBufferSource();
    source.buffer = noise(ctx, frames, 300);
    source.loop = true;
    const shape = ctx.createBiquadFilter();
    shape.type = kind === 'rain' ? 'bandpass' : 'lowpass';
    shape.frequency.value = kind === 'rain' ? 1800 : 520;
    shape.Q.value = 0.4;
    const level = ctx.createGain();
    level.gain.value = gain * 0.16;
    const swell = ctx.createOscillator();
    swell.frequency.value = swells / length;
    const depth = ctx.createGain();
    depth.gain.value = level.gain.value * (kind === 'waves' ? 0.75 : 0.2);
    swell.connect(depth).connect(level.gain);
    source.connect(shape).connect(level).connect(ctx.destination);
    // Any starting point closes the circle: both repeat with the loop.
    source.start();
    swell.start();
  }

  const both = await ctx.startRendering();
  const loop = new AudioBuffer({ length: frames, numberOfChannels: 2, sampleRate: RATE });
  let peak = 0;
  let energy = 0;
  for (let c = 0; c < 2; c++) {
    for (const v of both.getChannelData(c).subarray(lead)) {
      peak = Math.max(peak, Math.abs(v));
      energy += v * v;
    }
  }
  const scale = Math.min(LOUDNESS / Math.sqrt(energy / (frames * 2) || 1), PEAK / (peak || 1));
  for (let c = 0; c < 2; c++) {
    const from = both.getChannelData(c).subarray(lead);
    const to = loop.getChannelData(c);
    for (let i = 0; i < frames; i++) to[i] = from[i]! * scale;
  }
  return loop;
}

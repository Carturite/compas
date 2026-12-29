import type { MusicOrder, TrackId } from '../core/music.js';
import { renderLoop } from './synth.js';

/**
 * Plays one loop at a time, always entering and leaving softly: one in this page, and one in the whole of Compaz.
 * Whoever starts to sound takes a lock of the browser from the page that had it, and that one goes quiet.
 */

const FADE = 1.2;
const loops = new Map<TrackId, Promise<AudioBuffer>>();
let ctx: AudioContext | null = null;
let now: { track: TrackId; source: AudioBufferSourceNode; gain: GainNode } | null = null;
let wanted: MusicOrder | null = null;

const TURN = 'compaz:sonido';
let giveTurn: (() => void) | null = null;
let silenced: () => void = () => undefined;
/** Called when another page starts to sound, and this one has gone quiet. */
export const onSilenced = (then: () => void): void => void (silenced = then);

function takeTurn(): void {
  if (giveTurn) return;
  const { promise, resolve } = withResolver();
  giveTurn = resolve;
  navigator.locks.request(TURN, { steal: true }, () => promise).catch(() => {
    // Taken by another page. If this one had already let go, there is nothing to stop.
    if (giveTurn !== resolve) return;
    giveTurn = null;
    void setMusic(null);
    silenced();
  });
}
function withResolver(): { promise: Promise<void>; resolve: () => void } {
  let resolve = () => {};
  const promise = new Promise<void>((done) => (resolve = done));
  return { promise, resolve };
}

/** Ears hear in curves: the middle of the control should sound like the middle. */
const level = (volume: number) => (volume / 100) ** 1.6 * 1.6;

function slide(gain: GainNode, to: number, seconds: number): void {
  const t = ctx!.currentTime;
  gain.gain.cancelScheduledValues(t);
  gain.gain.setValueAtTime(gain.gain.value, t);
  gain.gain.linearRampToValueAtTime(to, t + seconds);
}

function fadeOut(): void {
  if (!now) return;
  slide(now.gain, 0, FADE);
  now.source.stop(ctx!.currentTime + FADE + 0.05);
  now = null;
}

function loopOf(track: TrackId): Promise<AudioBuffer> {
  const known = loops.get(track);
  if (known) return known;
  // Only the last one stays in memory.
  loops.clear();
  const loop = renderLoop(track);
  loops.set(track, loop);
  return loop;
}

/** Makes the page sound like `order`; null is silence. Asking twice for the same changes nothing. */
export async function setMusic(order: MusicOrder | null): Promise<void> {
  wanted = order;
  if (!order) {
    giveTurn?.();
    giveTurn = null;
    if (!now) return;
    fadeOut();
    await new Promise((done) => setTimeout(done, FADE * 1000 + 100));
    if (!wanted) await ctx?.suspend();
    return;
  }
  if (now?.track === order.track) {
    slide(now.gain, level(order.volume), 0.3);
    return;
  }
  const buffer = await loopOf(order.track);
  // While it was being made the person may have changed their mind.
  if (wanted?.track !== order.track || now?.track === order.track) return;
  ctx ??= new AudioContext();
  if (ctx.state !== 'running') {
    // Some browsers wait for a touch before letting a page sound.
    void ctx.resume();
    addEventListener('pointerdown', () => void (wanted && ctx?.resume()), { once: true });
  }
  takeTurn();
  fadeOut();
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  source.connect(gain).connect(ctx.destination);
  source.start();
  now = { track: order.track, source, gain };
  slide(gain, level(wanted.volume), FADE);
}

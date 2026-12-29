import { earnedDates } from './board.js';
import type { AppData, Piece } from './types.js';

/**
 * Soft music to keep company, written here as notes: nothing recorded, nothing borrowed. Each track is a loop of about
 * a minute, always the same. Pure: `platform/synth.ts` turns the notes into sound.
 */

export type TrackId = 'jardin' | 'caja' | 'telon' | 'norte' | 'marea';
export type Voice = 'pad' | 'pluck' | 'bell' | 'keys' | 'bass';

export interface Note {
  /** Seconds from the start of the loop. */
  at: number;
  dur: number;
  midi: number;
  voice: Voice;
  /** 0 to 1. */
  gain: number;
}

export interface Score {
  /** Length of the loop, in seconds. */
  length: number;
  notes: Note[];
  /** Rain is even; waves come and go a whole number of times per loop, so they also close the circle. */
  noise?: { kind: 'rain' | 'waves'; gain: number; swells: number };
}

/** Each track and how many earned pieces open it. They never close again: earned pieces only grow. */
export const TRACKS: readonly { id: TrackId; unlock: number }[] = [
  { id: 'jardin', unlock: 0 },
  { id: 'caja', unlock: 10 },
  { id: 'telon', unlock: 20 },
  { id: 'norte', unlock: 35 },
  { id: 'marea', unlock: 50 },
];

export const isTrack = (id: unknown): id is TrackId => TRACKS.some((t) => t.id === id);

export interface TrackSlot {
  id: TrackId;
  unlock: number;
  open: boolean;
  /** When it opened, to show it arriving once (0 = from the start, or not yet). */
  since: number;
}

export function trackSlots(pieces: readonly Piece[], all = false): TrackSlot[] {
  const dates = earnedDates(pieces);
  return TRACKS.map(({ id, unlock }) => ({
    id,
    unlock,
    open: all || dates.length >= unlock,
    since: unlock > 0 ? (dates[unlock - 1] ?? 0) : 0,
  }));
}

/** The track that opened with the piece that arrived at `at`, if any. */
export const trackOpenedAt = (pieces: readonly Piece[], at: number): TrackId | null =>
  trackSlots(pieces).find((t) => t.since > 0 && t.since === at)?.id ?? null;

/** The chosen track, or the first one while the chosen is still closed here. */
export function chosenTrack(data: Pick<AppData, 'pieces' | 'settings'>, all = false): TrackId {
  const slot = trackSlots(data.pieces, all).find((t) => t.id === data.settings.music);
  return slot?.open ? slot.id : TRACKS[0]!.id;
}

export interface MusicOrder {
  track: TrackId;
  /** 0 to 100. */
  volume: number;
}

/** What should sound now, only if the person turned it on: in a session, or while a page of Compaz is `open`. */
export function musicFor(data: AppData, all = false, open = false): MusicOrder | null {
  const { musicOn, musicVolume } = data.settings;
  if (!musicOn || musicVolume <= 0 || (data.state.kind !== 'focus' && !open)) return null;
  return { track: chosenTrack(data, all), volume: musicVolume };
}

// ---- Writing the notes ----

/** Always the same numbers for the same seed (mulberry32). */
export function randomFrom(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The note of `pool` (pitch classes) closest to `midi`. */
function nearest(midi: number, pool: readonly number[]): number {
  for (let d = 0; d < 12; d++) {
    if (pool.includes((midi - d + 120) % 12)) return midi - d;
    if (pool.includes((midi + d) % 12)) return midi + d;
  }
  return midi;
}

/** One bar of harmony: its bass and the notes above it. */
type Chord = readonly [bass: number, ...notes: number[]];
const classes = (c: Chord) => c.map((n) => n % 12);

/** A small phrase: beat within the phrase and how far it moves from the centre, in semitones before tuning. */
type Phrase = readonly (readonly [beat: number, move: number])[];

interface Tune {
  bars: number;
  beats: number;
  beat: number;
  chords: readonly Chord[];
  scale: readonly number[];
}

/** Sings phrases over the harmony: on the first beat with the chord, in between with the scale. */
function sing(
  t: Tune,
  voice: Voice,
  centre: number,
  phrases: readonly (Phrase | null)[],
  phraseBars: number,
  gain: number,
  hold: number,
  random: () => number,
): Note[] {
  const notes: Note[] = [];
  for (let p = 0; p * phraseBars < t.bars; p++) {
    const phrase = phrases[p % phrases.length];
    if (!phrase) continue;
    for (const [beat, move] of phrase) {
      const bar = p * phraseBars + Math.floor(beat / t.beats);
      const chord = t.chords[bar % t.chords.length]!;
      const midi = nearest(centre + move, beat % t.beats === 0 ? classes(chord) : t.scale);
      // Nobody plays like a clock: a hair late, a bit softer or louder.
      const at = (p * phraseBars * t.beats + beat) * t.beat + random() * 0.018;
      notes.push({ at, dur: hold * t.beat, midi, voice, gain: gain * (0.8 + random() * 0.2) });
    }
  }
  return notes;
}

/** The whole chord, held during its bar. */
function hold(t: Tune, voice: Voice, gain: number, withBass: number): Note[] {
  const bar = t.beats * t.beat;
  return Array.from({ length: t.bars }, (_, b) => {
    const [bass, ...notes] = t.chords[b % t.chords.length]!;
    return [
      ...notes.map((midi, i): Note => ({ at: b * bar + (voice === 'keys' ? i * 0.022 : 0), dur: bar, midi, voice, gain })),
      ...(withBass ? [{ at: b * bar, dur: bar * 0.9, midi: bass, voice: 'bass', gain: withBass } as Note] : []),
    ];
  }).flat();
}

/** The chord one note at a time, following a pattern of its steps (0 = bass). */
function arpeggio(t: Tune, voice: Voice, pattern: readonly (number | null)[], gain: number, random: () => number): Note[] {
  const step = (t.beats * t.beat) / pattern.length;
  const notes: Note[] = [];
  for (let b = 0; b < t.bars; b++) {
    const chord = t.chords[b % t.chords.length]!;
    pattern.forEach((n, i) => {
      if (n === null) return;
      const at = b * t.beats * t.beat + i * step + random() * 0.012;
      notes.push({ at, dur: step * 3, midi: chord[n % chord.length]!, voice, gain: gain * (i === 0 ? 1 : 0.7 + random() * 0.15) });
    });
  }
  return notes;
}

function finish(t: Tune, notes: Note[], noise?: Score['noise']): Score {
  const length = t.bars * t.beats * t.beat;
  const score: Score = { length, notes: notes.sort((a, b) => a.at - b.at) };
  return noise ? { ...score, noise } : score;
}

const SCORES: Record<TrackId, () => Score> = {
  /** Rain on the garden: warm chords and a few drops of melody. */
  jardin() {
    const t: Tune = {
      bars: 16, beats: 4, beat: 1, scale: [5, 7, 9, 0, 2],
      chords: [[41, 57, 60, 64], [45, 55, 60, 64], [38, 57, 60, 65], [46, 57, 62, 65], [41, 57, 60, 64], [45, 55, 60, 64], [43, 58, 62, 65], [36, 55, 58, 64]],
    };
    const r = randomFrom(11);
    const a: Phrase = [[0, 0], [1.5, 4], [2, 7], [4, 5], [6.5, 2]];
    const b: Phrase = [[0, 7], [1, 9], [2.5, 4], [4, 2]];
    return finish(t, [...hold(t, 'pad', 0.5, 0.55), ...sing(t, 'pluck', 72, [a, null, b, null, a, b, null, null], 2, 0.5, 2, r)],
      { kind: 'rain', gain: 0.4, swells: 2 });
  },
  /** A music box in three, half asleep. */
  caja() {
    const t: Tune = {
      bars: 24, beats: 3, beat: 60 / 80, scale: [0, 2, 4, 7, 9],
      chords: [[48, 64, 67], [45, 64, 69], [41, 65, 69], [43, 62, 67], [48, 64, 67], [40, 64, 67], [41, 65, 69], [43, 65, 71]],
    };
    const r = randomFrom(23);
    const a: Phrase = [[0, 0], [2, 4], [3, 7], [5, 4], [6, 5], [8, 2], [9, 0]];
    const b: Phrase = [[0, 9], [1, 7], [3, 4], [6, 5], [7, 4], [9, 2]];
    return finish(t, [
      ...arpeggio(t, 'bell', [0, 1, 2], 0.3, r),
      ...hold(t, 'pad', 0.22, 0.3),
      ...sing(t, 'bell', 79, [a, b, a, null, b, null], 4, 0.55, 2, r),
    ]);
  },
  /** Before the curtain: a lute that never hurries over soft strings. */
  telon() {
    const t: Tune = {
      bars: 16, beats: 4, beat: 60 / 66, scale: [2, 4, 5, 7, 9, 0],
      chords: [[38, 57, 62, 65], [46, 58, 62, 65], [41, 57, 60, 65], [36, 55, 60, 64], [38, 57, 62, 65], [43, 58, 62, 67], [46, 58, 62, 65], [45, 57, 60, 64]],
    };
    const r = randomFrom(37);
    const a: Phrase = [[0, 0], [2, 3], [3, 2], [4, 0], [6, -2]];
    const b: Phrase = [[0, 5], [1, 3], [2, 2], [4, 3]];
    return finish(t, [
      ...arpeggio(t, 'pluck', [0, 1, 2, 3, 2, 1, 2, 1], 0.42, r),
      ...hold(t, 'pad', 0.34, 0.25),
      ...sing(t, 'pluck', 74, [null, a, null, b, a, null, b, null], 2, 0.42, 2, r),
    ]);
  },
  /** Electric piano for a long evening. The compass, still. */
  norte() {
    const t: Tune = {
      bars: 16, beats: 4, beat: 60 / 70, scale: [0, 2, 4, 7, 9],
      chords: [[38, 57, 60, 64, 65], [43, 57, 59, 64, 65], [36, 55, 59, 62, 64], [45, 55, 59, 60, 64], [41, 57, 60, 64, 67], [40, 55, 59, 62, 64], [38, 57, 60, 64, 65], [43, 55, 60, 62, 65]],
    };
    const r = randomFrom(53);
    const a: Phrase = [[0.5, 0], [1, 3], [2.5, 7], [4, 5]];
    const b: Phrase = [[1, 9], [2, 7], [3.5, 3], [5, 0]];
    return finish(t, [...hold(t, 'keys', 0.4, 0.6), ...sing(t, 'keys', 74, [a, null, b, null, null, a, null, b], 2, 0.32, 1.5, r)],
      { kind: 'rain', gain: 0.1, swells: 2 });
  },
  /** The tide: almost only air. */
  marea() {
    const t: Tune = {
      bars: 12, beats: 4, beat: 60 / 48, scale: [2, 4, 6, 9, 11],
      chords: [[38, 57, 62, 66, 69], [38, 57, 62, 66, 69], [35, 57, 62, 66, 71], [43, 55, 62, 66, 71], [43, 57, 59, 62, 66], [45, 57, 62, 64, 69]],
    };
    const r = randomFrom(71);
    const a: Phrase = [[0, 0], [3, 5]];
    return finish(t, [...hold(t, 'pad', 0.5, 0.4), ...sing(t, 'bell', 78, [a, null, null, a, null, null], 2, 0.16, 3, r)],
      { kind: 'waves', gain: 0.9, swells: 6 });
  },
};

export const scoreOf = (id: TrackId): Score => SCORES[id]();

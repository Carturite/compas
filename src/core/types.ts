import type { FaceId } from './face.js';
import type { PaletteId, Tone } from './palette.js';
import type { Tried } from './gifts.js';
import type { MedalId } from './medals.js';
import type { CastId } from './scenes.js';

export type ProfileId = 'gentle' | 'medium' | 'deep' | 'own';

export interface Profile {
  id: ProfileId;
  focusMinutes: number;
  breakMinutes: number;
}

export interface Settings {
  /** Minutes the person wants to dedicate per day. 0 = not configured yet. */
  dailyMinutes: number;
  profile: ProfileId;
  /** The session a person made for themselves, used while the profile is `own`. */
  ownFocus: number;
  ownBreak: number;
  blockedSites: string[];
  strictMode: boolean;
  strictWaitMinutes: number;
  /** Share history, pieces and settings through the browser's own sync. Per device, never synced itself. */
  syncEnabled: boolean;
  /** The one background in use: a two-colour design (core/poster.ts) or a scene (core/scenes.ts), by id. */
  background: string;
  /** The two colours of every window. */
  palette: PaletteId;
  /** Which of the two the clock and the compass wear over a scene. */
  tone: Tone;
  /** The typeface of the clock on the screen. */
  face: FaceId;
  /** Scene where new characters arrive: the last one chosen as background. */
  scene: string;
  /** Track that accompanies the sessions (core/music.ts). */
  music: string;
  /** Off until the person asks for it. Per device, never synced: another computer must not start to sound by itself. */
  musicOn: boolean;
  /** 0 to 100. Per device too. */
  musicVolume: number;
}

export type State =
  | { kind: 'idle'; remindAt?: number }
  /**
   * `focus` and `rest`: the minutes it started with, so changing settings in the middle never changes it.
   * `done`: how many of them were already spent and counted before, when it goes on with one that was left.
   */
  | { kind: 'focus'; startedAt: number; endsAt: number; profile: ProfileId; focus?: number; rest?: number; done?: number; /** Over a design arranged by the person. */ own?: boolean }
  | { kind: 'break'; startedAt: number; endsAt: number }
  | { kind: 'waiting'; startedAt: number; endsAt: number };

export type StateKind = State['kind'];

export type Outcome = 'completed' | 'cancelled' | 'postponed';

export interface SessionRecord {
  at: number;
  /** ISO local date, YYYY-MM-DD */
  day: string;
  outcome: Outcome;
  profile: ProfileId;
  focusedMinutes: number;
}

/** Which character a piece is; it also tells its scene. See core/scenes.ts. */
export type PieceKind = CastId;

/**
 * Top-left cell of the piece on a floor of a scene; `flip` mirrors the drawing to face the other way.
 * `floor` is an index into its scene's floors (core/scenes.ts); absent means the main ground.
 */
export interface Placement {
  x: number;
  y: number;
  flip: boolean;
  floor?: number;
  /** Scene id (core/scenes.ts); absent means the garden, where everything lived before scenes. */
  scene?: string;
  /** Standing on top of another piece (its id) that has room on top: then x, y and floor follow that piece. */
  on?: string;
  /** Placement order: higher = placed later. Among pieces at the same depth, the last one placed is drawn in front. */
  z?: number;
  /** How big it is drawn: 1 (absent) is its own size. It also changes how many cells it takes (`shapeSize`). */
  size?: number;
}

/**
 * One piece earned by completing a focus session. It can stand once in every scene: `spots` holds at most one
 * placement per scene (each says its scene). A scene without a spot for it shows it in that scene's tray.
 */
export interface Piece {
  id: string;
  kind: PieceKind;
  earnedAt: number;
  spots: Placement[];
}

/** A piece as seen in one scene: where it stands there, or null while it waits in that scene's tray. */
export interface Placed {
  id: string;
  kind: PieceKind;
  earnedAt: number;
  placed: Placement | null;
}

/** A session that was left halfway: it can go on from there during the same day. Its minutes already count. */
export interface Pending {
  day: string;
  profile: ProfileId;
  focus: number;
  rest: number;
  done: number;
}

export interface AppData {
  version: 1;
  settings: Settings;
  state: State;
  /** On this device only, like the session itself. */
  pending?: Pending;
  history: SessionRecord[];
  pieces: Piece[];
  progress: Progress;
  medals: Medals;
  /** Development only: when this collection from scratch began, apart from the real one, to see how it feels to begin. */
  trial?: number;
  /** When synced parts last changed on this device, for "last edit wins" when merging. */
  stamps: Stamps;
}

/** What fills the bar (core/gifts.ts). Everything here only grows. */
export interface Progress {
  /** Sessions count from after this moment: when the bar started (0 = not yet). */
  since: number;
  /** What was already tried, once each. */
  done: string[];
  /** How many gifts were given. */
  given: number;
  /** Backgrounds that are open, and which gift brought each one (0 = it was open from before). */
  scenes: Record<string, number>;
  /** The same with the music that comes in gifts. */
  tracks: Record<string, number>;
}

/** When each medal arrived (core/medals.ts). */
export type Medals = Partial<Record<MedalId, number>>;

export interface Stamps {
  settings: number;
  board: number;
}

/** Versioned message protocol shared by extension pages, background and (stage 2) native host. */
export type Command =
  /** `fresh`: a whole one, even if another was left halfway. */
  /** `own`: the designs this device has arranged in another way (platform/poster.ts). */
  | { type: 'start'; fresh?: boolean; own?: string[] }
  | { type: 'cancel' }
  | { type: 'postpone'; minutes: number }
  | { type: 'endBreak' }
  | { type: 'getSnapshot' }
  | { type: 'saveSettings'; settings: Partial<Settings> }
  /** Something that only pages see was used: the screen, the collection, full screen. */
  | { type: 'tried'; what: Tried }
  /** Development only: the collection from scratch (start, stop), and moving it forward (step, fill, session, rest, medals). */
  | { type: 'trial'; act: 'start' | 'stop' | 'step' | 'fill' | 'session' | 'rest' | 'medals' }
  /** The screen, after moving pieces: every position of a scene at once, per scene id. */
  | { type: 'saveBoard'; layouts: Record<string, Record<string, Placement | null>> };

export interface Message<T = Command> {
  v: 1;
  payload: T;
}

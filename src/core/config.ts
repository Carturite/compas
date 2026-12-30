import type { AppData, Profile, ProfileId, Settings } from './types.js';

export const PROFILES: Record<Exclude<ProfileId, 'own'>, Profile> = {
  gentle: { id: 'gentle', focusMinutes: 25, breakMinutes: 5 },
  medium: { id: 'medium', focusMinutes: 50, breakMinutes: 10 },
  deep: { id: 'deep', focusMinutes: 90, breakMinutes: 20 },
};

export const PROFILE_ORDER = ['gentle', 'medium', 'deep'] as const;

/** Limits of a person's own session, in minutes; below `short` it is said kindly that it is more for trying. */
export const OWN = { focus: { min: 5, max: 90 }, rest: { min: 5, max: 30 }, short: 15 } as const;

/** Times offered for the day; any other can be written. */
export const GOALS: readonly number[] = [60, 120, 180, 240];

export const isProfile = (id: unknown): id is ProfileId => id === 'own' || PROFILE_ORDER.some((p) => p === id);

/** The session that starts with these settings. */
export const sessionOf = ({ profile, ownFocus, ownBreak }: Pick<Settings, 'profile' | 'ownFocus' | 'ownBreak'>): Profile =>
  profile === 'own' ? { id: 'own', focusMinutes: ownFocus, breakMinutes: ownBreak } : PROFILES[profile];

/** A break in proportion to the session, like the ones of the profiles: about a fifth, in steps of five. */
export const breakFor = (focus: number): number =>
  Math.min(OWN.rest.max, Math.max(OWN.rest.min, Math.round(focus / 25) * 5));

export const DEFAULT_SITES = ['tiktok.com', 'instagram.com', 'youtube.com', 'twitch.tv'];

export const DEFAULT_SETTINGS: Settings = {
  dailyMinutes: 0,
  profile: 'gentle',
  ownFocus: 40,
  ownBreak: 10,
  blockedSites: [...DEFAULT_SITES],
  strictMode: false,
  strictWaitMinutes: 20,
  syncEnabled: true,
  background: 'franjas',
  palette: 'azul',
  tone: 'ink',
  face: 'sistema',
  scene: 'jardin',
  music: 'norte',
  musicOn: false,
  musicVolume: 40,
};

export const HISTORY_LIMIT = 200;

export function createInitialData(): AppData {
  return {
    version: 1,
    settings: { ...DEFAULT_SETTINGS, blockedSites: [...DEFAULT_SITES] },
    state: { kind: 'idle' },
    history: [],
    pieces: [],
    progress: { since: 0, done: [], given: 0, scenes: {}, tracks: {} },
    medals: {},
    stamps: { settings: 0, board: 0 },
  };
}

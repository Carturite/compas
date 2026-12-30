import { isFace } from './face.js';
import { awardPiece, backgroundScene } from './board.js';
import { isBackground } from './backgrounds.js';
import { composed, rested } from './medals.js';
import { isTrack } from './music.js';
import { isPalette } from './palette.js';
import { sceneIndex } from './scenes.js';
import { DEFAULT_SETTINGS, HISTORY_LIMIT, isProfile, OWN, PROFILE_ORDER, sessionOf } from './config.js';
import { dayKey, MINUTE } from './time.js';
import type { AppData, Outcome, Pending, ProfileId, SessionRecord, Settings, State } from './types.js';

/**
 * Pure state machine. Every function takes the current data and "now",
 * and returns new data. Nothing here touches the browser.
 */

function record(
  data: AppData,
  now: number,
  outcome: Outcome,
  profile: ProfileId,
  focusedMinutes: number,
): SessionRecord[] {
  const entry: SessionRecord = { at: now, day: dayKey(now), outcome, profile, focusedMinutes };
  return [...data.history, entry].slice(-HISTORY_LIMIT);
}

type Focus = Extract<State, { kind: 'focus' }>;

/** One that started in a version from before does not carry its minutes. */
function minutesOf(data: AppData, state: Focus): { focus: number; rest: number } {
  const known = sessionOf({ ...data.settings, profile: state.profile });
  return { focus: state.focus ?? known.focusMinutes, rest: state.rest ?? known.breakMinutes };
}

/** The session that can go on now: left today, and of the same kind and length as the one chosen. */
export function resumable({ pending, settings }: AppData, now: number): Pending | null {
  if (!pending || pending.day !== dayKey(now)) return null;
  const { id, focusMinutes } = sessionOf(settings);
  return pending.profile === id && pending.focus === focusMinutes ? pending : null;
}

/** Validates what was stored. */
export function normalizePending(raw: unknown): Pending | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const { day, profile, focus, rest, done } = raw as Pending;
  const whole = [focus, rest, done].every((n) => Number.isInteger(n) && n > 0);
  return typeof day === 'string' && isProfile(profile) && whole && done < focus ? { day, profile, focus, rest, done } : undefined;
}

/** Leaves a session: its minutes count today, and what is left of it waits. */
function leave(data: AppData, state: Focus, now: number, outcome: Outcome): Omit<AppData, 'state'> {
  const { focus, rest } = minutesOf(data, state);
  const before = state.done ?? 0;
  const spent = Math.min(elapsedMinutes(state, now), focus - before);
  const done = before + spent;
  const pending = done > 0 && done < focus ? { day: dayKey(now), profile: state.profile, focus, rest, done } : data.pending;
  return { ...data, history: record(data, now, outcome, state.profile, spent), pending };
}

/** Starts a session, or goes on with the one left today unless a `fresh` one is wanted. `own`: designs arranged by the person. */
export function start(data: AppData, now: number, fresh = false, own: readonly string[] = []): AppData {
  if (data.state.kind !== 'idle') return data;
  const { id, focusMinutes: focus, breakMinutes: chosen } = sessionOf(data.settings);
  const left = fresh ? null : resumable(data, now);
  const { done, rest } = left ?? { done: 0, rest: chosen };
  return {
    ...data,
    // Beginning another one and leaving at once does not lose the one that was waiting.
    pending: left ? undefined : data.pending,
    state: {
      kind: 'focus',
      startedAt: now,
      endsAt: now + (focus - done) * MINUTE,
      profile: id,
      focus,
      rest,
      ...(done && { done }),
      ...(own.includes(data.settings.background) && { own: true }),
    },
  };
}

function elapsedMinutes(state: { startedAt: number }, now: number): number {
  return Math.max(0, Math.floor((now - state.startedAt) / MINUTE));
}

export function cancel(data: AppData, now: number): AppData {
  const { state, settings } = data;
  if (state.kind === 'break') return endBreak(data);
  if (state.kind !== 'focus') return data;
  const next: State = settings.strictMode
    ? { kind: 'waiting', startedAt: now, endsAt: now + settings.strictWaitMinutes * MINUTE }
    : { kind: 'idle' };
  return { ...leave(data, state, now, 'cancelled'), state: next };
}

export function postpone(data: AppData, now: number, minutes: number): AppData {
  const { state } = data;
  if (state.kind !== 'focus') return data;
  const safeMinutes = clamp(Math.round(minutes), 1, 240);
  return { ...leave(data, state, now, 'postponed'), state: { kind: 'idle', remindAt: now + safeMinutes * MINUTE } };
}

export function endBreak(data: AppData): AppData {
  if (data.state.kind !== 'break') return data;
  return { ...data, state: { kind: 'idle' } };
}

/**
 * Development helper: completes a focus session right now (starting one if idle,
 * closing a break first). Same rules as a real completion, so it earns a piece.
 */
export function completeNow(data: AppData, now: number): AppData {
  let d = data;
  if (d.state.kind === 'break') d = endBreak(d);
  if (d.state.kind === 'idle') d = start(d, now);
  if (d.state.kind !== 'focus') return data;
  return advance({ ...d, state: { ...d.state, endsAt: now } }, now);
}

/** Development helper: the break ends right now, as if its time had passed. */
export function restNow(data: AppData, now: number): AppData {
  return data.state.kind === 'break' ? advance({ ...data, state: { ...data.state, endsAt: now } }, now) : data;
}

/** Applies every transition whose time has come. Safe to call at any moment. */
export function advance(data: AppData, now: number): AppData {
  let current = data;
  for (let i = 0; i < 4; i++) {
    const next = step(current, now);
    if (next === current) return current;
    current = next;
  }
  return current;
}

function step(data: AppData, now: number): AppData {
  const { state } = data;
  switch (state.kind) {
    case 'focus': {
      if (now < state.endsAt) return data;
      const { focus, rest } = minutesOf(data, state);
      // What was spent before leaving it is already in the history.
      const history = record(data, state.endsAt, 'completed', state.profile, focus - (state.done ?? 0));
      return {
        ...data,
        history,
        pending: undefined,
        medals: state.own ? composed(data.medals, state.endsAt) : data.medals,
        pieces: awardPiece(data.pieces, state.endsAt, backgroundScene(data)),
        state: {
          kind: 'break',
          startedAt: state.endsAt,
          endsAt: state.endsAt + rest * MINUTE,
        },
      };
    }
    case 'break':
      return now >= state.endsAt ? { ...data, state: { kind: 'idle' }, medals: rested(data.medals, state.endsAt) } : data;
    case 'waiting':
      return now >= state.endsAt ? { ...data, state: { kind: 'idle' } } : data;
    case 'idle':
      return state.remindAt !== undefined && now >= state.remindAt
        ? { ...data, state: { kind: 'idle' } }
        : data;
  }
}

export function saveSettings(data: AppData, patch: Partial<Settings>): AppData {
  const merged: Settings = { ...data.settings, ...patch };
  // Choosing a scene as background also makes it the one where characters arrive. A version from before the
  // two-colour designs were backgrounds only knows `scene`: the background follows it, unless a design is in use.
  if (sceneIndex(patch.background) >= 0) merged.scene = patch.background!;
  else if (patch.background === undefined && sceneIndex(patch.scene) >= 0 && sceneIndex(merged.background) >= 0) {
    merged.background = patch.scene!;
  }
  const settings: Settings = {
    dailyMinutes: clamp(Math.round(merged.dailyMinutes), 0, 16 * 60),
    profile: isProfile(merged.profile) ? merged.profile : 'gentle',
    ownFocus: clamp(Math.round(merged.ownFocus), OWN.focus.min, OWN.focus.max),
    ownBreak: clamp(Math.round(merged.ownBreak), OWN.rest.min, OWN.rest.max),
    blockedSites: [...new Set(merged.blockedSites)],
    strictMode: Boolean(merged.strictMode),
    strictWaitMinutes: clamp(Math.round(merged.strictWaitMinutes), 1, 120),
    syncEnabled: merged.syncEnabled !== false,
    background: isBackground(merged.background) ? merged.background : DEFAULT_SETTINGS.background,
    palette: isPalette(merged.palette) ? merged.palette : DEFAULT_SETTINGS.palette,
    tone: merged.tone === 'paper' ? 'paper' : 'ink',
    face: isFace(merged.face) ? merged.face : DEFAULT_SETTINGS.face,
    scene: sceneIndex(merged.scene) >= 0 ? merged.scene : DEFAULT_SETTINGS.scene,
    music: isTrack(merged.music) ? merged.music : DEFAULT_SETTINGS.music,
    musicOn: merged.musicOn === true,
    musicVolume: clamp(Math.round(merged.musicVolume), 0, 100),
  };
  // Never trapped: turning strict mode off releases any pending wait.
  const state: State =
    !settings.strictMode && data.state.kind === 'waiting' ? { kind: 'idle' } : data.state;
  return { ...data, settings, state };
}

export function isBlocking(state: State): boolean {
  return state.kind === 'focus' || state.kind === 'waiting';
}

export function focusedMinutesOn(history: SessionRecord[], day: string): number {
  return history.filter((r) => r.day === day).reduce((sum, r) => sum + r.focusedMinutes, 0);
}

export type Suggestion = { direction: 'lower' | 'higher'; profile: ProfileId } | null;

/**
 * Gentle adjustment: suggest (never force) a shorter profile after repeated cancels,
 * or a longer one after a run of completed sessions. A session of one's own is already a choice: nothing to suggest.
 */
export function suggestProfile(history: SessionRecord[], current: ProfileId): Suggestion {
  if (current === 'own') return null;
  const decided = history.filter((r) => r.outcome !== 'postponed');
  const idx = PROFILE_ORDER.indexOf(current);
  const last3 = decided.slice(-3);
  const cancels = last3.filter((r) => r.outcome === 'cancelled').length;
  if (last3.length === 3 && cancels >= 2 && idx > 0) {
    return { direction: 'lower', profile: PROFILE_ORDER[idx - 1]! };
  }
  const last4 = decided.slice(-4);
  const steady =
    last4.length === 4 && last4.every((r) => r.outcome === 'completed' && r.profile === current);
  if (steady && idx < PROFILE_ORDER.length - 1) {
    return { direction: 'higher', profile: PROFILE_ORDER[idx + 1]! };
  }
  return null;
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

import { adviceForLeaving, type AdviceKey } from '../core/advice.js';
import { focusedMinutesOn, resumable, suggestProfile, type Suggestion } from '../core/machine.js';
import { dayKey, MINUTE } from '../core/time.js';
import type { AppData } from '../core/types.js';

/** Everything a page needs to render, computed once in the background. */
export interface Snapshot {
  data: AppData;
  now: number;
  todayMinutes: number;
  /** Minutes left of a session that was left today and can go on (0 = none). */
  resume: number;
  suggestion: Suggestion;
  leavingAdvice: AdviceKey;
  /** Sites of the list that cannot be blocked here until the person gives access. */
  closed: string[];
}

export function buildSnapshot(data: AppData, now: number, closed: string[]): Snapshot {
  const { state } = data;
  let ratio = 0;
  if (state.kind === 'focus') {
    ratio = Math.min(1, Math.max(0, 1 - (state.endsAt - now) / (state.endsAt - state.startedAt + (state.done ?? 0) * MINUTE)));
  }
  const left = resumable(data, now);
  return {
    data,
    now,
    todayMinutes: focusedMinutesOn(data.history, dayKey(now)),
    resume: left ? left.focus - left.done : 0,
    suggestion: suggestProfile(data.history, data.settings.profile),
    leavingAdvice: adviceForLeaving(ratio, data.history, now),
    closed,
  };
}

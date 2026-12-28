export const MINUTE = 60_000;

/** Local calendar day as YYYY-MM-DD. */
export function dayKey(ts: number): string {
  const d = new Date(ts);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Whole minutes left, rounded up. No page counts seconds: that would ask for attention. */
export function minutesLeft(ms: number): number {
  return Math.max(0, Math.ceil(ms / MINUTE));
}

/**
 * Where the compass needle points, in degrees from its opening (the way out). It starts almost a full turn
 * away and reaches 0, the opening itself, exactly when the time is over.
 */
export function needleAngle(startedAt: number, endsAt: number, now: number): number {
  const left = (endsAt - now) / Math.max(1, endsAt - startedAt);
  return -300 * Math.min(1, Math.max(0, left));
}

/** Toolbar badge: minutes left with an "m", e.g. "12m". */
export function badgeText(ms: number): string {
  return `${minutesLeft(ms)}m`;
}

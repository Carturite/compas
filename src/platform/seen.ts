/**
 * What each place of the interface has already shown, so a piece only falls the first time it is seen there.
 * Cosmetic and per device: it stays in this browser and losing it only repeats an animation.
 */
const key = (place: string) => `compaz:visto:${place}`;

/** Where the bar and its gifts are remembered; what was seen of a test collection is apart, and starts again with it. */
export const giftPlace = (what: 'barra' | 'regalo' | 'despues' | 'abre' | `fondo:${string}`, trial?: number): string => (trial ? `${what}:prueba:${trial}` : what);

/** Another page of Compaz, open at the same time, has just shown something. */
export const onSeen = (cb: (place: string) => void): void =>
  window.addEventListener('storage', (event) => event.key?.startsWith(key('')) && cb(event.key.slice(key('').length)));

/** Time of the newest piece already shown in that place (0 = nothing yet). */
export function seenUpTo(place: string): number {
  try {
    return Number(localStorage.getItem(key(place))) || 0;
  } catch {
    return 0;
  }
}

export function markSeen(place: string, at: number): void {
  try {
    if (at > seenUpTo(place)) localStorage.setItem(key(place), String(at));
  } catch {
    // Without storage the piece just falls again next time.
  }
}

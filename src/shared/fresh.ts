import type { AppData } from '../core/types.js';
import { giftPlace, markSeen, onSeen, seenUpTo } from '../platform/seen.js';
import { onGift } from './gift.js';
import { giftWaits } from './medal.js';

/** The backgrounds that came in a gift and nobody has touched yet. What a closed gift brings is not told before opening it. */
export function newBackgrounds(data: AppData): string[] {
  const { scenes, given } = data.progress;
  return Object.entries(scenes)
    .filter(([id, n]) => n > 0 && !(n === given && giftWaits(data)) && !seenUpTo(giftPlace(`fondo:${id}`, data.trial)))
    .map(([id]) => id);
}

export const touchedBackground = (id: string, data: AppData): void => markSeen(giftPlace(`fondo:${id}`, data.trial), 1);

/** A gift was opened, or a background touched, here or in another page. */
export function onFresh(then: () => void): void {
  onGift(then);
  onSeen((place) => (place.startsWith('fondo:') || place.startsWith('regalo')) && then());
}

import { giftDate } from '../core/music.js';
import { medalsSince, newestMedal, type MedalId } from '../core/medals.js';
import type { AppData } from '../core/types.js';
import { giftPlace, markSeen, seenUpTo } from '../platform/seen.js';
import { S } from './strings.js';

/** A medal is told once, wherever it is seen first, and then it stays in the collection. */
const PLACE = 'medallas';

export const medalArt = (id: MedalId): string => `<img class="medal" src="../medallas/${id}.png" alt="" draggable="false">`;

/** The ones this page is telling: they stay while it is open, and fall into place only the first time. */
let telling: MedalId[] = [];
/** Two that arrive one right after the other are told together. */
const TOGETHER = 5000;
let told = -TOGETHER;
let fell = 0;

/** A gift that is still closed here: what it brings is not told before opening it. */
export const giftWaits = ({ pieces, progress, trial }: AppData) =>
  progress.given > 0 && giftDate(pieces, progress.given) > seenUpTo(giftPlace('regalo', trial));

function look(data: AppData): void {
  const { medals } = data;
  // A hidden page tells nobody: another one will.
  if (document.hidden || giftWaits(data)) return;
  const fresh = medalsSince(medals, seenUpTo(PLACE));
  if (fresh.length) {
    telling = performance.now() - told < TOGETHER ? [...telling, ...fresh] : fresh;
    told = performance.now();
  }
  markSeen(PLACE, newestMedal(medals));
}

const words = () => (telling.length > 1 ? S.medals.several(telling.length) : S.medals.one(S.medals.each[telling[0]!].name));

/** A line with the medals that just arrived; touching it goes to the collection. Empty most of the time. */
export function medalNote(data: AppData): string {
  look(data);
  if (!telling.length) return '';
  const falls = fell !== newestMedal(data.medals);
  fell = newestMedal(data.medals);
  const art = telling.slice(0, 3).map((id, i) => `<span class="drop${falls ? ' falls' : ''}" style="--delay:${500 + i * 250}ms">${medalArt(id)}</span>`);
  return `<button type="button" class="medal-note" data-action="medals"><span class="medal-row">${art.join('')}</span><span class="small">${words()}</span></button>`;
}

/** The same, only to say it. Empty when there is nothing that was not told yet. */
export function medalWords(data: AppData): string {
  if (!medalsSince(data.medals, seenUpTo(PLACE)).length) return '';
  look(data);
  return telling.length ? words() : '';
}

/** This page has moved on: what it was telling is in the collection. */
export const medalsTold = (): void => void (telling = []);

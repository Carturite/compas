import { medalsSince, newestMedal, type MedalId } from '../core/medals.js';
import type { AppData } from '../core/types.js';
import { markSeen, seenUpTo } from '../platform/seen.js';
import { S } from './strings.js';

/** A medal is told once, wherever it is seen first, and then it stays in the collection. */
const PLACE = 'medallas';

export const medalArt = (id: MedalId): string => `<img class="medal" src="../medallas/${id}.png" alt="" draggable="false">`;

/** The ones this page is telling: they stay while it is open, and fall into place only the first time. */
let telling: MedalId[] = [];
let fell = 0;

function look({ medals }: Pick<AppData, 'medals'>): void {
  // A hidden page tells nobody: another one will.
  if (document.hidden) return;
  const fresh = medalsSince(medals, seenUpTo(PLACE));
  if (fresh.length) telling = fresh;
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
  return words();
}

/** This page has moved on: what it was telling is in the collection. */
export const medalsTold = (): void => void (telling = []);

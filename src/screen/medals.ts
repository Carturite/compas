import { MEDALS, newestMedal } from '../core/medals.js';
import type { Medals } from '../core/types.js';
import { markSeen, seenUpTo } from '../platform/seen.js';
import { MEDAL } from '../shared/icons.js';
import { medalArt } from '../shared/medal.js';
import { S } from '../shared/strings.js';

/** The medals in the panel of the collection: the ones that arrived, each with what it keeps. Without any there is no section. */
const PLACE = 'coleccion:medallas';
const box = document.getElementById('medals')!;
let medals: Medals = {};
let showing = false;
/** Up to when they had been seen before this visit. */
let seen = 0;

export const hasAny = (): boolean => MEDALS.some((id) => id in medals);
export const hasNew = (): boolean => newestMedal(medals) > (showing ? seen : seenUpTo(PLACE));

let drawn = '';
function draw(): void {
  if (!showing) return;
  const mine = MEDALS.filter((id) => id in medals);
  box.hidden = !mine.length;
  const html = `<h3><span class="dot face" aria-hidden="true">${MEDAL}</span>${S.medals.title}<span class="small muted">${S.collection.count(mine.length, MEDALS.length)}</span></h3>
    <p class="small muted">${S.medals.story}</p>
    <ul class="medals">${mine.map((id) => {
      const { name, how } = S.medals.each[id];
      return `<li class="${medals[id]! > seen ? 'new' : ''}">${medalArt(id)}<strong class="small">${name}</strong><span class="small muted">${how}</span></li>`;
    }).join('')}</ul>`;
  if (html !== drawn) box.innerHTML = drawn = html;
}

/** The panel opens or closes. */
export function show(next: boolean): void {
  if (next && !showing) seen = seenUpTo(PLACE);
  showing = next;
  draw();
  if (showing) markSeen(PLACE, newestMedal(medals));
}

/** Its section was touched. */
export function looked(): void {
  seen = newestMedal(medals);
  draw();
}

export function update(next: Medals): void {
  medals = next;
}

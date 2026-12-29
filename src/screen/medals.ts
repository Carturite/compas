import { MEDALS, newestMedal } from '../core/medals.js';
import type { Medals } from '../core/types.js';
import { markSeen, seenUpTo } from '../platform/seen.js';
import { MEDAL } from '../shared/icons.js';
import { medalArt } from '../shared/medal.js';
import { S } from '../shared/strings.js';

/** The medals in the panel of the collection: all of them, each with how it comes; those still to come, softly. */
const PLACE = 'coleccion:medallas';
const box = document.getElementById('medals')!;
let medals: Medals = {};
let showing = false;
/** Up to when they had been seen before this visit. */
let seen = 0;

export const hasNew = (): boolean => newestMedal(medals) > (showing ? seen : seenUpTo(PLACE));

let drawn = '';
function draw(): void {
  if (!showing) return;
  const have = MEDALS.filter((id) => id in medals).length;
  const html = `<h3><span class="dot face" aria-hidden="true">${MEDAL}</span>${S.medals.title}<span class="small muted">${S.collection.have(have, MEDALS.length)}</span></h3>
    <p class="small muted">${S.medals.story}</p>
    <ul class="medals">${MEDALS.map((id) => {
      const { name, how } = S.medals.each[id];
      const at = medals[id] ?? 0;
      return `<li class="${at ? '' : 'to-be'}${at > seen ? ' new' : ''}">${medalArt(id)}<strong class="small">${name}</strong><span class="small muted">${how}</span></li>`;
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

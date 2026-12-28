import { chapterOf, viewOf } from '../core/board.js';
import { castName, homeOf, sceneData, SCENES } from '../core/scenes.js';
import { send } from '../platform/messaging.js';
import { markSeen, seenUpTo } from '../platform/seen.js';
import { mountBackground, sceneToShow } from '../shared/board.js';
import { dropPiece } from '../shared/drop.js';
import type { Snapshot } from '../shared/snapshot.js';
import { S } from '../shared/strings.js';

/**
 * The collection book: one chapter per scene, with every piece drawn for it. What arrived since the last visit
 * falls into its place; what is still to come shows as a silhouette. Only looks: arranging lives in settings.
 */

const chapters = document.getElementById('chapters')!;
const page = document.getElementById('page')!;
let snap: Snapshot | null = null;
let chapter = -1;
let drawn = '';

const placeOf = (scene: number) => `coleccion:${sceneData(scene).id}`;

/** Opens on the chapter of the last piece that arrived; without pieces, on the scene in the background. */
function firstChapter(s: Snapshot): number {
  const last = s.data.pieces.reduce<{ at: number; scene: number }>(
    (best, p) => (p.earnedAt > best.at ? { at: p.earnedAt, scene: homeOf(p.kind) } : best),
    { at: 0, scene: -1 },
  );
  return last.scene >= 0 ? last.scene : sceneToShow(s.data);
}

function render(): void {
  if (!snap) return;
  const { pieces } = snap.data;
  if (chapter < 0) chapter = firstChapter(snap);
  const slots = chapterOf(pieces, chapter);
  const key = JSON.stringify([chapter, slots]);
  if (key === drawn) return;
  drawn = key;

  const { id, name } = sceneData(chapter);
  mountBackground(viewOf(pieces, chapter), { scene: chapter });
  chapters.querySelectorAll<HTMLElement>('[role="tab"]').forEach((tab, i) => {
    tab.setAttribute('aria-selected', String(i === chapter));
    tab.tabIndex = i === chapter ? 0 : -1;
  });
  page.setAttribute('aria-labelledby', `chapter-${id}`);

  const seen = seenUpTo(placeOf(chapter));
  let order = 0;
  const items = slots.map(({ kind, count, since }) => {
    if (!count) {
      return `<li class="slot hidden-piece"><span class="art">${dropPiece(kind)}</span><span class="name muted">${S.collection.toCome}</span></li>`;
    }
    const falls = since > seen;
    const times = count > 1 ? `<span class="count">×${count}</span>` : '';
    return `<li class="slot"><span class="art">${dropPiece(kind, { falls, order: falls ? order++ : 0 })}${times}</span><span class="name">${castName(kind)}</span></li>`;
  });
  const have = slots.filter((s) => s.count > 0).length;
  page.innerHTML = `<div class="chapter">
      <div><h2>${name}</h2><p class="muted">${S.collection.story[id] ?? ''}</p></div>
      <p class="small muted">${S.collection.have(have, slots.length)}</p>
    </div>
    <ul class="slots">${items.join('')}</ul>`;
  markSeen(placeOf(chapter), Math.max(...slots.map((s) => s.since)));
}

function open(next: number): void {
  chapter = next;
  render();
}

document.getElementById('title')!.textContent = S.collection.title;
chapters.setAttribute('aria-label', S.collection.title);
chapters.innerHTML = SCENES.map(
  (s, i) =>
    `<button type="button" class="chip" role="tab" id="chapter-${s.id}" aria-controls="page" data-chapter="${i}">${s.name}</button>`,
).join('');
chapters.addEventListener('click', (event) => {
  const tab = (event.target as HTMLElement).closest<HTMLElement>('[data-chapter]');
  if (tab) open(Number(tab.dataset.chapter));
});
chapters.addEventListener('keydown', (event) => {
  const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
  if (!step) return;
  open((chapter + step + SCENES.length) % SCENES.length);
  chapters.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
});

async function refresh(): Promise<void> {
  const next = await send({ type: 'getSnapshot' });
  if (next) snap = next;
  render();
}

// A session ended while the book was open: the new piece falls into its place.
chrome.storage.onChanged.addListener(() => void refresh());
void refresh();

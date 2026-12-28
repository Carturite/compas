import { chapterOf, viewOf } from '../core/board.js';
import { chosenTrack, trackSlots, type TrackId } from '../core/music.js';
import { castName, homeOf, sceneData, SCENES } from '../core/scenes.js';
import { send } from '../platform/messaging.js';
import { isDevBuild } from '../platform/env.js';
import { setMusic } from '../platform/player.js';
import { markSeen, seenUpTo } from '../platform/seen.js';
import { mountBackground, sceneToShow } from '../shared/board.js';
import { dropArt, dropPiece } from '../shared/drop.js';
import type { Snapshot } from '../shared/snapshot.js';
import { S } from '../shared/strings.js';

/**
 * The collection book: one chapter per scene, with every piece drawn for it. What arrived since the last visit
 * falls into its place; what is still to come shows as a silhouette. The last chapter is the music, which can be
 * heard and chosen here. The rest only looks: arranging lives in settings.
 */

const chapters = document.getElementById('chapters')!;
const page = document.getElementById('page')!;
let snap: Snapshot | null = null;
let chapter = -1;
let drawn = '';

/** The chapter after the scenes. */
const MUSIC = SCENES.length;
const ICONS = '../musica/';
/** Track being heard in this page. */
let hearing: TrackId | null = null;

const placeOf = (scene: number) => `coleccion:${sceneData(scene).id}`;

/** Opens on the chapter of the last piece that arrived; without pieces, on the scene in the background. */
function firstChapter(s: Snapshot): number {
  const last = s.data.pieces.reduce<{ at: number; scene: number }>(
    (best, p) => (p.earnedAt > best.at ? { at: p.earnedAt, scene: homeOf(p.kind) } : best),
    { at: 0, scene: -1 },
  );
  return last.scene >= 0 ? last.scene : sceneToShow(s.data);
}

function selectTab(): void {
  chapters.querySelectorAll<HTMLElement>('[role="tab"]').forEach((tab, i) => {
    tab.setAttribute('aria-selected', String(i === chapter));
    tab.tabIndex = i === chapter ? 0 : -1;
  });
}

/** What is still to come: only silhouettes, named once for all of them. */
function toCome(drawings: readonly string[], cls = ''): string {
  if (!drawings.length) return '';
  const items = drawings.map((d) => `<li class="slot hidden-piece"><span class="art">${d}</span></li>`).join('');
  return `<h3 class="to-come">${S.collection.toCome}</h3><ul class="slots waiting ${cls}" aria-hidden="true">${items}</ul>`;
}

function renderMusic(s: Snapshot): void {
  const slots = trackSlots(s.data.pieces, isDevBuild());
  const chosen = chosenTrack(s.data, isDevBuild());
  // During a session its own music may be sounding: here it is only chosen.
  const quiet = s.data.state.kind === 'focus';
  if (quiet) hear(null);
  const key = JSON.stringify([chapter, slots, chosen, hearing, quiet, s.data.settings.musicOn]);
  if (key === drawn) return;
  const focused = (document.activeElement as HTMLElement | null)?.dataset;
  const again = focused?.hear ? `[data-hear="${focused.hear}"]` : focused?.use ? `[data-use="${focused.use}"]` : '';
  drawn = key;
  mountBackground(viewOf(s.data.pieces, sceneToShow(s.data)), { scene: sceneToShow(s.data) });
  selectTab();
  page.setAttribute('aria-labelledby', 'chapter-musica');
  const seen = seenUpTo('coleccion:musica');
  const items = slots.filter((t) => t.open).map(({ id, since }) => {
    const { name, about } = S.music.tracks[id];
    const on = hearing === id;
    const listen = quiet
      ? ''
      : `<button type="button" class="chip" data-hear="${id}" aria-pressed="${on}" aria-label="${on ? S.music.stop : S.music.listen}: ${name}">${on ? S.music.stop : S.music.listen}</button>`;
    return `<li class="slot track"><span class="art">${dropArt(`${ICONS}${id}.svg`, { falls: since > seen })}</span>
      <span class="name"><strong>${name}</strong><br><span class="muted">${about}</span></span>
      <span class="row">${listen}<button type="button" class="chip" data-use="${id}" aria-pressed="${id === chosen}" aria-label="${id === chosen ? S.music.using : S.music.use}: ${name}">${id === chosen ? S.music.using : S.music.use}</button></span></li>`;
  });
  page.innerHTML = `<div class="chapter">
      <div><h2>${S.music.title}</h2><p class="muted">${S.music.story}</p></div>
      <p class="small muted">${S.collection.have(slots.filter((t) => t.open).length, slots.length)}</p>
    </div>
    <label class="use-music"><input type="checkbox" id="music-on" ${s.data.settings.musicOn ? 'checked' : ''}> ${S.music.switch}</label>
    <ul class="slots tracks">${items.join('')}</ul>
    ${toCome(slots.filter((t) => !t.open).map((t) => dropArt(`${ICONS}${t.id}.svg`)), 'records')}`;
  if (again) page.querySelector<HTMLElement>(again)?.focus();
  markSeen('coleccion:musica', Math.max(...slots.map((t) => t.since)));
}

/** Hears a track here, or silence. */
function hear(track: TrackId | null): void {
  hearing = track;
  void setMusic(track && snap ? { track, volume: snap.data.settings.musicVolume } : null);
}

page.addEventListener('click', async (event) => {
  const el = (event.target as HTMLElement).closest<HTMLElement>('[data-hear], [data-use]');
  if (!el) return;
  if (el.dataset.hear) {
    const track = el.dataset.hear as TrackId;
    hear(hearing === track ? null : track);
  } else snap = await send({ type: 'saveSettings', settings: { music: el.dataset.use! } });
  render();
});
page.addEventListener('change', (event) => {
  const box = event.target as HTMLInputElement;
  if (box.id === 'music-on') void send({ type: 'saveSettings', settings: { musicOn: box.checked } });
});

function render(): void {
  if (!snap) return;
  const { pieces } = snap.data;
  if (chapter < 0) chapter = firstChapter(snap);
  if (chapter === MUSIC) return renderMusic(snap);
  const slots = chapterOf(pieces, chapter);
  const key = JSON.stringify([chapter, slots]);
  if (key === drawn) return;
  drawn = key;

  const { id, name } = sceneData(chapter);
  mountBackground(viewOf(pieces, chapter), { scene: chapter });
  selectTab();
  page.setAttribute('aria-labelledby', `chapter-${id}`);

  const seen = seenUpTo(placeOf(chapter));
  let order = 0;
  // Who already arrived goes first, the last one ahead.
  const here = slots.filter((s) => s.count > 0).sort((a, b) => b.since - a.since);
  const items = here.map(({ kind, count, since }) => {
    const falls = since > seen;
    const times = count > 1 ? `<span class="count">×${count}</span>` : '';
    return `<li class="slot"><span class="art">${dropPiece(kind, { falls, order: falls ? order++ : 0 })}${times}</span><span class="name">${castName(kind)}</span></li>`;
  });
  page.innerHTML = `<div class="chapter">
      <div><h2>${name}</h2><p class="muted">${S.collection.story[id] ?? ''}</p></div>
      <p class="small muted">${S.collection.have(here.length, slots.length)}</p>
    </div>
    ${here.length ? `<ul class="slots">${items.join('')}</ul>` : `<p>${S.collection.empty}</p>`}
    ${toCome(slots.filter((s) => !s.count).map((s) => dropPiece(s.kind)))}`;
  markSeen(placeOf(chapter), Math.max(...slots.map((s) => s.since)));
}

function open(next: number): void {
  if (next !== MUSIC) hear(null);
  chapter = next;
  render();
}

document.getElementById('title')!.textContent = S.collection.title;
chapters.setAttribute('aria-label', S.collection.title);
chapters.innerHTML = SCENES.map(
  (s, i) =>
    `<button type="button" class="chip" role="tab" id="chapter-${s.id}" aria-controls="page" data-chapter="${i}">${s.name}</button>`,
).join('') + `<button type="button" class="chip" role="tab" id="chapter-musica" aria-controls="page" data-chapter="${MUSIC}">${S.music.title}</button>`;
chapters.addEventListener('click', (event) => {
  const tab = (event.target as HTMLElement).closest<HTMLElement>('[data-chapter]');
  if (tab) open(Number(tab.dataset.chapter));
});
chapters.addEventListener('keydown', (event) => {
  const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
  if (!step) return;
  open((chapter + step + MUSIC + 1) % (MUSIC + 1));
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

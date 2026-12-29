import { chosenTrack, trackSlots, type TrackId } from '../core/music.js';
import { opensAll } from '../platform/env.js';
import { send } from '../platform/messaging.js';
import { ownMusic } from '../platform/presence.js';
import { setMusic } from '../platform/player.js';
import { markSeen, seenUpTo } from '../platform/seen.js';
import { NOTE, PAUSE, PLAY, TRACK_ICONS } from '../shared/icons.js';
import type { Snapshot } from '../shared/snapshot.js';
import { S } from '../shared/strings.js';

/**
 * The music in the panel of the collection: touching a track chooses it. With the music on, that is already hearing it;
 * with it off, each one can be heard first, only while the panel is open.
 */

const PLACE = 'coleccion:musica';
const box = document.getElementById('music')!;
let snap: Snapshot | null = null;
let hearing: TrackId | null = null;
let showing = false;
/** Up to when it had been seen before this visit. */
let seen = 0;
let drawn = '';
let on: { snapshot(s: Snapshot): void; say(text: string): void };

const slots = () => (snap ? trackSlots(snap.data.pieces, opensAll(snap.data)) : []);
const newest = () => Math.max(0, ...slots().map((t) => t.since));

/** A track opened and the panel has not shown it yet. */
export const hasNew = (): boolean => newest() > (showing ? seen : seenUpTo(PLACE));

function hear(track: TrackId | null): void {
  if (track === hearing) return;
  hearing = track;
  void setMusic(track && snap ? { track, volume: snap.data.settings.musicVolume || 50 } : ownMusic());
}

function draw(): void {
  if (!snap || !showing) return;
  const all = slots();
  const chosen = chosenTrack(snap.data, opensAll(snap.data));
  const { musicOn } = snap.data.settings;
  const key = JSON.stringify([all, chosen, hearing, seen, musicOn]);
  if (key === drawn) return;
  drawn = key;
  const { hear: heard, use } = box.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset : {};
  const open = all.filter((t) => t.open);
  const items = open.map(({ id, since }) => {
    const { name, about } = S.music.tracks[id];
    const listen = `${hearing === id ? S.music.stop : S.music.listen}: ${name}`;
    return `<li><button type="button" class="track${since > seen ? ' new' : ''}" data-use="${id}" aria-pressed="${id === chosen}" title="${id === chosen ? S.music.using : S.music.use}"><span class="dot face">${TRACK_ICONS[id]}</span><span><strong>${name}</strong><br><span class="small muted">${about}</span></span></button>${musicOn ? '' : `<button type="button" class="dot big" data-hear="${id}" aria-pressed="${hearing === id}" aria-label="${listen}" title="${listen}">${hearing === id ? PAUSE : PLAY}</button>`}</li>`;
  });
  const closed = all.filter((t) => !t.open).map((t) => `<span class="dot face">${TRACK_ICONS[t.id]}</span>`);
  box.innerHTML = `<h3><span class="dot face" aria-hidden="true">${NOTE}</span>${S.music.title}<span class="small muted">${S.collection.have(open.length, all.length)}</span></h3>
    <p class="small muted">${S.music.story}</p><ul class="tracks">${items.join('')}</ul>
    ${closed.length ? `<p class="small muted to-come">${S.collection.toCome}</p><div class="waiting" aria-hidden="true">${closed.join('')}</div>` : ''}`;
  const again = heard ? `[data-hear="${heard}"]` : use ? `[data-use="${use}"]` : '';
  if (again) box.querySelector<HTMLElement>(again)?.focus({ preventScroll: true });
}

/** The panel opens or closes. */
export function show(next: boolean): void {
  if (next && !showing) seen = seenUpTo(PLACE);
  showing = next;
  if (!showing) return hear(null);
  draw();
  markSeen(PLACE, newest());
}

export function update(next: Snapshot): void {
  snap = next;
  if (next.data.settings.musicOn) hear(null);
  draw();
}

export function setup(handlers: typeof on): void {
  on = handlers;
}

box.addEventListener('click', async (event) => {
  const el = (event.target as HTMLElement).closest<HTMLElement>('[data-hear], [data-use]');
  if (!el) return;
  if (el.dataset.hear) {
    const track = el.dataset.hear as TrackId;
    hear(hearing === track ? null : track);
    return draw();
  }
  const id = el.dataset.use as TrackId;
  const next = await send({ type: 'saveSettings', settings: { music: id } });
  if (!next) return;
  on.snapshot(next);
  on.say(next.data.settings.musicOn ? S.music.chosen(S.music.tracks[id].name) : S.music.chosenOff(S.music.tracks[id].name));
});

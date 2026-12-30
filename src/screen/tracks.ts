import { chosenTrack, trackSlots, type TrackId } from '../core/music.js';
import { opensAll } from '../platform/env.js';
import { send } from '../platform/messaging.js';
import { ownMusic } from '../platform/presence.js';
import { onSilenced, setMusic } from '../platform/player.js';
import { markSeen, seenUpTo } from '../platform/seen.js';
import { NOTE, PAUSE, PLAY, SPEAKER, TRACK_ICONS } from '../shared/icons.js';
import type { Snapshot } from '../shared/snapshot.js';
import { S } from '../shared/strings.js';

/**
 * The music in the panel of the collection: touching a track chooses it, and touching the chosen one turns the music on or
 * off. With the music off, the others can be heard first, only while the panel is open. The volume is right there, and is
 * heard as it moves.
 */

const PLACE = 'coleccion:musica';
const box = document.getElementById('music')!;
let snap: Snapshot | null = null;
let hearing: TrackId | null = null;
let showing = false;
/** Up to when it had been seen before this visit. */
let seen = 0;
/** Already touched in this visit: no longer news. */
const touched = new Set<string>();
let drawn = '';
let on: { snapshot(s: Snapshot): void; say(text: string): void };

/** Kept apart from what is drawn again, so it can be moved without being replaced. */
const loud = document.createElement('label');
loud.className = 'loud';
loud.title = S.music.volume;
loud.innerHTML = `${SPEAKER}<input type="range" min="5" max="100" step="5" aria-label="${S.music.volume}">`;
const volume = loud.querySelector('input')!;
/** How far it is painted. */
const fill = () => volume.style.setProperty('--at', `${((Number(volume.value) - 5) / 95) * 100}%`);
/** It is being moved and not stored yet. */
let volumeTimer = 0;

const slots = () => (snap ? trackSlots(snap.data, opensAll(snap.data)) : []);
const newest = () => Math.max(0, ...slots().map((t) => t.since));

/** A track opened and the panel has not shown it yet. */
export const hasNew = (): boolean => newest() > (showing ? seen : seenUpTo(PLACE));

function hear(track: TrackId | null): void {
  if (track === hearing) return;
  hearing = track;
  void setMusic(track ? { track, volume: Number(volume.value) } : ownMusic());
}

function draw(): void {
  if (!snap || !showing) return;
  const all = slots();
  const chosen = chosenTrack(snap.data, opensAll(snap.data));
  const { musicOn } = snap.data.settings;
  const key = JSON.stringify([all, chosen, hearing, seen, [...touched], musicOn]);
  if (key === drawn) return;
  drawn = key;
  const { hear: heard, use } = box.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset : {};
  const open = all.filter((t) => t.open);
  const items = open.map(({ id, since }) => {
    const { name, about } = S.music.tracks[id];
    const mine = id === chosen;
    const sounds = hearing === id || (mine && musicOn);
    const listen = `${sounds ? S.music.stop : S.music.listen}: ${name}`;
    return `<li><button type="button" class="track${since > seen && !touched.has(id) ? ' new' : ''}" data-use="${id}" aria-pressed="${mine}" title="${mine ? (sounds ? S.music.stop : S.music.listen) : S.music.use}"><span class="dot face">${TRACK_ICONS[id]}</span><span><strong>${name}</strong><br><span class="small muted">${about}</span></span></button><button type="button" class="dot big" data-hear="${id}" aria-pressed="${sounds}" aria-label="${listen}" title="${listen}">${sounds ? PAUSE : PLAY}</button></li>`;
  });
  box.innerHTML = `<h3><span class="dot face" aria-hidden="true">${NOTE}</span>${S.music.title}<span class="small muted">${S.collection.count(open.length, all.length)}</span></h3>
    <p class="small muted">${S.music.story}</p><ul class="tracks">${items.join('')}</ul>`;
  box.querySelector('h3 > .muted')!.before(loud);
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

/** Its section was touched. */
export function looked(): void {
  seen = newest();
  draw();
}

export function update(next: Snapshot): void {
  snap = next;
  if (!volumeTimer) volume.value = String(next.data.settings.musicVolume);
  fill();
  if (next.data.settings.musicOn) hear(null);
  draw();
}

export function setup(handlers: typeof on): void {
  on = handlers;
}

// Another tab of Compaz started to sound: here it stops.
onSilenced(() => {
  hearing = null;
  draw();
});

// It follows the hand, without a write for every pixel.
volume.addEventListener('input', () => {
  clearTimeout(volumeTimer);
  fill();
  const musicVolume = Number(volume.value);
  if (hearing) void setMusic({ track: hearing, volume: musicVolume });
  volumeTimer = window.setTimeout(async () => {
    const mine = volumeTimer;
    const next = await send({ type: 'saveSettings', settings: { musicVolume } });
    if (mine !== volumeTimer) return;
    volumeTimer = 0;
    if (next) on.snapshot(next);
  }, 100);
});

box.addEventListener('click', async (event) => {
  const el = (event.target as HTMLElement).closest<HTMLElement>('[data-hear], [data-use]');
  if (!el) return;
  if (!snap) return;
  const id = (el.dataset.hear ?? el.dataset.use) as TrackId;
  const { musicOn } = snap.data.settings;
  const mine = id === chosenTrack(snap.data, opensAll(snap.data));
  touched.add(id);
  // One being heard is paused; and one that is not chosen can be heard first, while the music is off.
  if (hearing === id ? mine || el.dataset.hear : el.dataset.hear && !mine && !musicOn) {
    hear(hearing === id ? null : id);
    return draw();
  }
  const next = await send({ type: 'saveSettings', settings: mine ? { musicOn: !musicOn } : { music: id } });
  if (!next) return;
  on.snapshot(next);
  if (mine && musicOn) return on.say(S.music.paused);
  on.say(next.data.settings.musicOn ? S.music.chosen(S.music.tracks[id].name) : S.music.chosenOff(S.music.tracks[id].name));
});

import { PROFILE_ORDER, PROFILES } from '../core/config.js';
import { nextUnlock, PIECE_KINDS, viewOf } from '../core/board.js';
import { openBackgrounds } from '../core/backgrounds.js';
import { DESIGNS } from '../core/poster.js';
import { SCENES } from '../core/scenes.js';
import { isDevBuild } from '../platform/env.js';
import { parseSiteList } from '../core/sites.js';
import type { ProfileId } from '../core/types.js';
import { originsFor } from '../platform/blocking.js';
import { send } from '../platform/messaging.js';
import { backgroundToShow, designSvg, sceneToShow } from '../shared/board.js';
import '../shared/palette.js';
import { CLOCK, LOCK, NOTE, PAUSE, RING, SCREEN, SYNC } from '../shared/icons.js';
import type { Snapshot } from '../shared/snapshot.js';
import { S } from '../shared/strings.js';
import { open as openEditor, setupEditor, updateEditor } from '../shared/editor.js';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const form = $<HTMLFormElement>('form');
const daily = $<HTMLInputElement>('daily');
const sites = $<HTMLTextAreaElement>('sites');
const strict = $<HTMLInputElement>('strict');
const wait = $<HTMLInputElement>('wait');
const waitRow = $<HTMLDivElement>('wait-row');
const sync = $<HTMLInputElement>('sync');
const music = $<HTMLInputElement>('music');
const volume = $<HTMLInputElement>('volume');
const musicRow = $<HTMLDivElement>('music-row');
const status = $<HTMLSpanElement>('status');
const editBoard = $<HTMLButtonElement>('edit-board');

let pieces: Snapshot['data']['pieces'] = [];
let latest: Snapshot | null = null;

/** A session as an open ring, bigger the longer it is, with its break waiting in the opening. */
function sessionArc(id: ProfileId): string {
  const { focusMinutes, breakMinutes } = PROFILES[id];
  const r = 26 * Math.sqrt(focusMinutes / PROFILES.deep.focusMinutes);
  const at = r * Math.SQRT1_2;
  return `<svg class="arc" width="68" height="68" viewBox="-34 -34 68 68" aria-hidden="true">
    <circle r="${r.toFixed(1)}" pathLength="360" stroke-dasharray="284 76" transform="rotate(-7)"></circle>
    <circle class="rest" cx="${at.toFixed(1)}" cy="${(-at).toFixed(1)}" r="${(1.2 * Math.sqrt(breakMinutes)).toFixed(1)}"></circle>
  </svg>`;
}

/** Every background as a small picture, first the designs that come with Compaz; the closed scenes say when they open. */
let drawnScenes = '';
function showBackgrounds(open: readonly string[], shown: string): void {
  const pick = $('scene-pick');
  if (drawnScenes !== open.join()) {
    drawnScenes = open.join();
    const designs = DESIGNS.map(
      (id) => `<label class="choice scene"><input type="radio" name="scene" value="${id}" />${designSvg(id)}<span><strong>${S.screen.designs[id]}</strong></span></label>`,
    );
    const scenes = SCENES.map(({ id, name, unlock }) => {
      const closed = !open.includes(id);
      return `<label class="choice scene"><input type="radio" name="scene" value="${id}"${closed ? ' disabled' : ''} />
        <img src="../escenas/${id}/fondo.webp" alt="" />
        <span><strong>${name}</strong>${closed ? `<br><span class="small muted">${S.pieces.opensWith(unlock)}</span>` : ''}</span></label>`;
    });
    pick.innerHTML = [...designs, ...scenes].join('');
  }
  pick.querySelector<HTMLInputElement>(`input[value="${shown}"]`)!.checked = true;
}

/** Board, pieces card and editor: refreshed on every change, without touching the form. */
function showPieces(snap: Snapshot): void {
  latest = snap;
  pieces = snap.data.pieces;
  const distinct = new Set(pieces.map((p) => p.kind)).size;
  const active = backgroundToShow(snap.data);
  // The tray of the scene in the background: pieces not placed there yet.
  const inTray = active.kind === 'scene' ? viewOf(pieces, active.scene).filter((p) => !p.placed).length : 0;
  const lines = pieces.length ? [S.pieces.summary(distinct, PIECE_KINDS.length, inTray)] : [S.pieces.none];
  const next = nextUnlock(pieces);
  if (next) lines.push(S.pieces.next(next.left));
  $('pieces-summary').innerHTML = lines.map((l) => `<span class="block">${l}</span>`).join('');
  showBackgrounds(openBackgrounds(pieces, isDevBuild()), active.id);
  updateEditor(pieces);
}

/** The name of a section, with its icon. */
function head(id: string, art: string, text: string): void {
  const el = $(id);
  el.classList.add('head');
  el.innerHTML = `<span class="dot face" aria-hidden="true">${art}</span>${text}`;
}

function setText(): void {
  const o = S.options;
  $('title').textContent = o.title;
  head('daily-label', CLOCK, o.daily);
  $('minutes').textContent = o.minutes;
  head('profile-label', RING, o.profile);
  head('sites-label', LOCK, o.sites);
  $('sites-hint').textContent = o.sitesHint;
  head('strict-label', PAUSE, o.strict);
  $('strict-hint').textContent = o.strictHint;
  $('wait-label').textContent = o.wait;
  head('sync-label', SYNC, o.sync);
  $('sync-hint').textContent = o.syncHint;
  head('music-label', NOTE, S.music.switch);
  $('music-hint').textContent = S.music.hint;
  $('volume-label').textContent = S.music.volume;
  $('save').textContent = o.save;
  $('scene-pick-label').textContent = S.pieces.background;
  head('pieces-title', SCREEN, S.pieces.title);
  editBoard.textContent = S.pieces.edit;
  $('open-collection').textContent = S.collection.title;
  $('profiles').innerHTML = PROFILE_ORDER.map(
    (id) => `<label class="choice"><input type="radio" name="profile" value="${id}" />
      ${sessionArc(id)}<span><strong>${S.profiles[id].name}</strong><br><span class="small muted">${S.profiles[id].detail}</span></span></label>`,
  ).join('');
}

function fill(snap: Snapshot): void {
  const s = snap.data.settings;
  daily.value = String(s.dailyMinutes);
  sites.value = s.blockedSites.join('\n');
  strict.checked = s.strictMode;
  wait.value = String(s.strictWaitMinutes);
  waitRow.hidden = !s.strictMode;
  sync.checked = s.syncEnabled;
  music.checked = s.musicOn;
  volume.value = String(s.musicVolume);
  musicRow.hidden = !s.musicOn;
  form.querySelector<HTMLInputElement>(`input[name="profile"][value="${s.profile}"]`)!.checked = true;
}

strict.addEventListener('change', async () => {
  waitRow.hidden = !strict.checked;
  // Applied immediately so turning it off always releases a pending wait.
  await send({ type: 'saveSettings', settings: { strictMode: strict.checked } });
});

sync.addEventListener('change', async () => {
  // Applied at once; turning it on brings in what other devices already shared.
  showPieces(await send({ type: 'saveSettings', settings: { syncEnabled: sync.checked } }));
});

// Both at once: during a session they are heard right away.
music.addEventListener('change', async () => {
  musicRow.hidden = !music.checked;
  await send({ type: 'saveSettings', settings: { musicOn: music.checked } });
});
volume.addEventListener('change', async () => {
  await send({ type: 'saveSettings', settings: { musicVolume: Number(volume.value) } });
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const list = parseSiteList(sites.value);
  // Must be requested inside the click, before any other await.
  let granted = true;
  try {
    granted = await chrome.permissions.request({ origins: list.flatMap(originsFor) });
  } catch {
    granted = false;
  }
  const profile = (form.querySelector<HTMLInputElement>('input[name="profile"]:checked')?.value ??
    'gentle') as ProfileId;
  const snap = await send({
    type: 'saveSettings',
    settings: {
      dailyMinutes: Number(daily.value),
      profile,
      blockedSites: list,
      strictMode: strict.checked,
      strictWaitMinutes: Number(wait.value),
      syncEnabled: sync.checked,
    },
  });
  fill(snap);
  showPieces(snap);
  status.textContent = granted ? S.options.saved : S.options.permissionDenied;
  setTimeout(() => (status.textContent = ''), 3000);
});

editBoard.addEventListener('click', () => openEditor(pieces, latest ? sceneToShow(latest.data) : 0));

$('scene-pick').addEventListener('change', async (event) => {
  showPieces(await send({ type: 'saveSettings', settings: { background: (event.target as HTMLInputElement).value } }));
});

setupEditor({
  onSnapshot: showPieces,
  onClose: () => {
    editBoard.focus();
  },
  saved: () => pieces,
});

// Another page (popup, background) changed something: keep the board in sync.
chrome.storage.onChanged.addListener(async () => showPieces(await send({ type: 'getSnapshot' })));

setText();
void send({ type: 'getSnapshot' }).then((snap) => {
  fill(snap);
  showPieces(snap);
});

import { musicFor, type MusicOrder } from '../core/music.js';
import type { AppData } from '../core/types.js';
import { isDevBuild } from './env.js';
import { send } from './messaging.js';
import { hasHiddenPage } from './music.js';
import { setMusic } from './player.js';
import { onDataChanged } from './storage.js';

/**
 * Whether a page of Compaz (the screen, the settings) is open, so the music can stay with it. Each page holds a shared
 * lock of the browser while it lives: closing it, or a crash, lets it go by itself, and nothing has to be counted.
 */
const OPEN = 'compaz:abierta';
/** Without a hidden page (Firefox) one of them sounds, the one that holds this. */
const SOUNDS = 'compaz:suena';

const forever = () => new Promise<never>(() => undefined);

export async function isPageOpen(): Promise<boolean> {
  const { held = [], pending = [] } = await navigator.locks.query();
  // One that is waiting for its turn is open too: `whenAllClose` may be ahead of it in the queue.
  return [...held, ...pending].some((l) => l.name === OPEN && l.mode === 'shared');
}

let waiting = false;
/** Tells once when no page is left. Asking again while it waits changes nothing. */
export async function whenAllClose(then: () => void): Promise<void> {
  if (waiting || !(await isPageOpen()) || waiting) return;
  waiting = true;
  await navigator.locks.request(OPEN, () => undefined);
  waiting = false;
  then();
}

let order: MusicOrder | null = null;
let isPlayer = false;
/** What this page itself has to sound like now; null when the hidden page, or another tab, takes care of it. */
export const ownMusic = (): MusicOrder | null => (isPlayer ? order : null);

/** Called once by each page that the music stays with. */
export function keepCompany(): void {
  void navigator.locks.request(OPEN, { mode: 'shared' }, forever);
  // The background looks who is open and gives the order. Looking here first makes sure this page already counts.
  const asked = navigator.locks.query().then(() => send({ type: 'getSnapshot' }));
  if (hasHiddenPage()) return;
  const play = (data: AppData) => {
    const next = musicFor(data, isDevBuild(), true);
    if (JSON.stringify(next) === JSON.stringify(order)) return;
    order = next;
    if (isPlayer) void setMusic(order);
  };
  onDataChanged(play);
  void asked.then((snap) => snap && play(snap.data));
  void navigator.locks.request(SOUNDS, () => {
    isPlayer = true;
    if (order) void setMusic(order);
    return forever();
  });
}

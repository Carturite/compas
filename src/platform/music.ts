import type { MusicOrder } from '../core/music.js';

/**
 * Who sounds. In Chrome, a hidden page of the extension (chrome.offscreen) that lives only while there is music, so it
 * sounds only once, and goes on without a cut when one of several pages closes. Firefox has no such page: there one of the open pages plays (presence.ts).
 */
export const hasHiddenPage = (): boolean => 'offscreen' in chrome;

const PAGE = 'offscreen/offscreen.html';

export interface MusicMessage {
  music: MusicOrder | null;
}
export const isMusicMessage = (m: unknown): m is MusicMessage => typeof m === 'object' && m !== null && 'music' in m;

const isOpen = async () => (await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })).length > 0;

let last: Promise<void> = Promise.resolve();
let latest: MusicOrder | null = null;

/** Orders go one after another, and only the latest matters. Music must never get in the way of a session. */
export function orderMusic(order: MusicOrder | null): void {
  if (!hasHiddenPage()) return;
  latest = order;
  last = last.then(obey).catch((err: unknown) => console.warn('[compaz] music', err));
}

async function obey(): Promise<void> {
  const order = latest;
  if (!(await isOpen())) {
    if (!order) return;
    await chrome.offscreen.createDocument({
      url: PAGE,
      reasons: ['AUDIO_PLAYBACK'],
      justification: 'Música suave mientras haya una página de Compaz abierta, si la persona la encendió.',
    });
  }
  const message: MusicMessage = { music: order };
  await chrome.runtime.sendMessage(message);
  // It already faded out: nothing stays running.
  if (!order && !latest) await chrome.offscreen.closeDocument();
}

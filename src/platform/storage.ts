import { normalizePieces, piecesFromHistory } from '../core/board.js';
import { normalizeProgress, progressFrom } from '../core/gifts.js';
import { medalsFrom, normalizeMedals } from '../core/medals.js';
import { createInitialData, DEFAULT_SETTINGS } from '../core/config.js';
import { normalizePending } from '../core/machine.js';
import type { AppData } from '../core/types.js';

const KEY = 'compaz';
/** The real collection, put away while another one from scratch is being tried (development only). */
const REAL = 'compaz:real';

export async function loadData(): Promise<AppData> {
  const raw = (await chrome.storage.local.get(KEY))[KEY] as Partial<AppData> | undefined;
  if (!raw || raw.version !== 1) return createInitialData();
  const history = Array.isArray(raw.history) ? raw.history : [];
  // Data from before the board existed gets one piece per session already completed.
  const pieces = Array.isArray(raw.pieces) ? normalizePieces(raw.pieces) : piecesFromHistory(history);
  const progress = normalizeProgress(raw.progress, pieces) ?? progressFrom(pieces);
  // Before designs and scenes were one list, the background was the scene.
  const settings = { ...DEFAULT_SETTINGS, background: raw.settings?.scene ?? DEFAULT_SETTINGS.background, ...raw.settings };
  return {
    version: 1,
    settings,
    state: raw.state ?? { kind: 'idle' },
    pending: normalizePending(raw.pending),
    history,
    pieces,
    progress,
    medals: normalizeMedals(raw.medals) ?? medalsFrom({ history, progress, settings }),
    ...(raw.trial && { trial: raw.trial }),
    stamps: {
      settings: Number(raw.stamps?.settings) || 0,
      board: Number(raw.stamps?.board) || 0,
    },
  };
}

export async function saveData(data: AppData): Promise<void> {
  await chrome.storage.local.set({ [KEY]: data });
}

/** Puts the real collection away, untouched, and begins another one. Beginning again keeps the one already put away. */
export async function startTrial(now: number): Promise<void> {
  const stored = await chrome.storage.local.get([KEY, REAL]);
  const real = stored[REAL] ?? stored[KEY] ?? createInitialData();
  await chrome.storage.local.set({ [REAL]: real, [KEY]: { ...createInitialData(), trial: now } });
}

/** Brings the real one back, as it was. */
export async function stopTrial(): Promise<void> {
  const real = (await chrome.storage.local.get(REAL))[REAL];
  if (!real) return;
  await chrome.storage.local.set({ [KEY]: real });
  await chrome.storage.local.remove(REAL);
}

export function onDataChanged(cb: (data: AppData) => void): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    const change = changes[KEY];
    if (area === 'local' && change?.newValue) cb(change.newValue as AppData);
  });
}

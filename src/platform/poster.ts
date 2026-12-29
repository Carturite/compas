import { fromSaved, homeOf, toSaved, type Item } from '../core/poster.js';

/** Where the figures and the clock are on the screen, for each background. They stay in this browser: every screen has its own size and taste. */
const KEY = 'compaz:pantalla';

interface Stored {
  sets?: Record<string, unknown>;
}

function read(): Stored {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return typeof raw === 'object' && raw !== null ? (raw as Stored) : {};
  } catch {
    return {};
  }
}

export const loadItems = (background: string): Item[] => fromSaved(read().sets?.[background], homeOf(background));

export function savePoster(background: string, items: readonly Item[]): void {
  try {
    const { sets } = read();
    localStorage.setItem(KEY, JSON.stringify({ sets: { ...sets, [background]: toSaved(items) } }));
  } catch {
    // Without storage the composition lasts while the page is open.
  }
}

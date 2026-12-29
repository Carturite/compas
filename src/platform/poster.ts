import { DESIGNS, fromSaved, homeOf, isOwn, toSaved, type Item, type View } from '../core/poster.js';

/** Where the figures and the clock are on the screen, for each background. They stay in this browser: every screen has its own size and taste. */
const KEY = 'compaz:pantalla';

interface Stored {
  sets?: Record<string, unknown>;
  /** The shape of the screen each one was arranged on. */
  views?: Record<string, View>;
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

/** As they were left in the other backgrounds. */
export const loadOthers = (background: string): Item[][] =>
  Object.keys(read().sets ?? {}).filter((id) => id !== background).map(loadItems);

/** The designs this person has arranged in their own way. */
export const ownDesigns = (): string[] => DESIGNS.filter((id) => isOwn(loadItems(id), homeOf(id)));

/** The screen it was arranged on; unknown for what was saved before this was stored. */
export function loadView(background: string): View | null {
  const v = read().views?.[background];
  return v && v.w > 0 && v.h > 0 ? { w: v.w, h: v.h } : null;
}

export function savePoster(background: string, items: readonly Item[], view: View): void {
  try {
    const { sets, views } = read();
    localStorage.setItem(KEY, JSON.stringify({ sets: { ...sets, [background]: toSaved(items) }, views: { ...views, [background]: view } }));
  } catch {
    // Without storage the composition lasts while the page is open.
  }
}

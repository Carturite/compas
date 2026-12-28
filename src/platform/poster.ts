import { DESIGNS, fromSaved, homeOf, toSaved, type DesignId, type Item } from '../core/poster.js';

/** The compositions of the two-colour screen. They stay in this browser: every screen has its own size and taste. */
const KEY = 'compaz:pantalla';

interface Stored {
  design?: unknown;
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

export function loadDesign(): DesignId {
  const { design } = read();
  return DESIGNS.find((d) => d.id === design)?.id ?? 'franjas';
}

export const loadItems = (design: DesignId): Item[] => fromSaved(read().sets?.[design], homeOf(design));

export function savePoster(design: DesignId, items: readonly Item[]): void {
  try {
    const { sets } = read();
    localStorage.setItem(KEY, JSON.stringify({ design, sets: { ...sets, [design]: toSaved(items) } }));
  } catch {
    // Without storage the composition lasts while the page is open.
  }
}

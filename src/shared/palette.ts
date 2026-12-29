import { DEFAULT_SETTINGS } from '../core/config.js';
import { isPalette, type PaletteId } from '../core/palette.js';
import { loadData, onDataChanged } from '../platform/storage.js';

/**
 * Puts the chosen colours on the page: importing this is enough. Pages stay hidden until they have a palette
 * (base.css), so the last one used is remembered in this browser to paint at once, before asking the storage.
 */
const KEY = 'compaz:paleta';
const listeners: (() => void)[] = [];

function apply(id: unknown): void {
  const palette: PaletteId = isPalette(id) ? id : DEFAULT_SETTINGS.palette;
  if (document.documentElement.dataset.palette === palette) return;
  document.documentElement.dataset.palette = palette;
  try {
    localStorage.setItem(KEY, palette);
  } catch {
    // Without storage the page only takes a moment longer to know its colours.
  }
  listeners.forEach((tell) => tell());
}

/** For what is painted by hand (a canvas, a filter): called on every change of colours. */
export const onPalette = (tell: () => void): void => void listeners.push(tell);

/** One of the colours in use, as written in base.css. */
export const colour = (name: 'paper' | 'ink'): string =>
  getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();

let last: string | null = null;
try {
  last = localStorage.getItem(KEY);
} catch {
  // The default one, then.
}
apply(last);
onDataChanged((data) => apply(data.settings.palette));
void loadData().then((data) => apply(data.settings.palette));

import type { PieceKind } from '../core/types.js';
import { artUrl } from './board.js';

interface DropOptions {
  alt?: string;
  falls?: boolean;
  order?: number;
  /** Milliseconds before the first one, and between one and the next. */
  wait?: number;
  gap?: number;
}

/**
 * A piece on its own, standing on its little shadow. With `falls` it comes down softly and settles in place:
 * the one celebration of Compaz, shared by the break, the collection and whatever comes next. The movement is
 * all CSS (`.drop` in base.css) and is off with "reduce motion". Pair it with platform/seen.ts to play it once.
 */
export const dropPiece = (kind: PieceKind, options: DropOptions = {}): string =>
  drop(`<img src="${artUrl(kind)}" alt="${options.alt ?? ''}" draggable="false">`, options);

/** The same with any other drawing. */
export function drop(art: string, options: Omit<DropOptions, 'alt'> = {}): string {
  const { falls = false, order = 0, wait = 0, gap = 90 } = options;
  // Several at once fall one after another, but the last one never keeps anyone waiting.
  const delay = wait + Math.min(order, 8) * gap;
  return `<span class="drop${falls ? ' falls' : ''}" style="--delay:${delay}ms">${art}</span>`;
}

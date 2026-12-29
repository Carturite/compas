import { arrivedAt } from '../core/board.js';
import { castName } from '../core/scenes.js';
import { seenUpTo } from '../platform/seen.js';
import { dropPiece } from './drop.js';
import type { Snapshot } from './snapshot.js';
import { S } from './strings.js';

/** The break is told once, wherever it is seen first: the popup or the screen. Pages mark it with `markSeen`. */
export const BREAK_PLACE = 'recreo';

/** The piece this session brought, falling into place the first time it is seen. Touching it goes to meet it in the screen. */
export function arrivalPiece(s: Snapshot, at: number): string {
  const piece = arrivedAt(s.data.pieces, at);
  if (!piece) return '';
  return `<button class="arrived" data-action="collection" aria-label="${S.collection.open}: ${castName(piece.kind)}">${dropPiece(piece.kind, { falls: at > seenUpTo(BREAK_PLACE) })}</button>`;
}

/** Who arrived. */
export function arrivalText(s: Snapshot, at: number): string {
  const piece = arrivedAt(s.data.pieces, at);
  const title = piece ? S.break.piece(castName(piece.kind), piece.count) : S.break.title;
  return `<p class="title">${title}</p>${piece ? '' : `<p class="small muted">${S.break.complete}</p>`}`;
}

export function arrival(s: Snapshot, at: number): string {
  return `<div class="stack arrival">${arrivalPiece(s, at)}<div>${arrivalText(s, at)}</div></div>`;
}

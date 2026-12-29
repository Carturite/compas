import { arrivedAt } from '../core/board.js';
import { trackOpenedAt } from '../core/music.js';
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

/** Who arrived, and what it opened if it opened something. */
export function arrivalText(s: Snapshot, at: number): string {
  const piece = arrivedAt(s.data.pieces, at);
  const title = piece ? S.break.piece(castName(piece.kind), piece.count) : S.break.title;
  return `<p class="title">${title}</p>${piece ? openedNote(s, at) : `<p class="small muted">${S.break.complete}</p>`}`;
}

export function arrival(s: Snapshot, at: number): string {
  return `<div class="stack arrival">${arrivalPiece(s, at)}<div>${arrivalText(s, at)}</div></div>`;
}

/** The track that opened with it, if any: said once, in the break. Backgrounds come in gifts (gift.ts). */
function openedNote(s: Snapshot, at: number): string {
  const track = trackOpenedAt(s.data.pieces, at);
  return track ? `<p class="small opened">${S.music.opened(S.music.tracks[track].name)}</p>` : '';
}

import { arrivedAt, justOpened } from '../core/board.js';
import { trackJustOpened } from '../core/music.js';
import { castName, sceneData } from '../core/scenes.js';
import { seenUpTo } from '../platform/seen.js';
import { dropPiece } from './drop.js';
import type { Snapshot } from './snapshot.js';
import { S } from './strings.js';

/** The break is told once, wherever it is seen first: the popup or the screen. Pages mark it with `markSeen`. */
export const BREAK_PLACE = 'recreo';

/** The piece this session brought, falling into place the first time it is seen. Touching it opens the book. */
export function arrival(s: Snapshot, at: number): string {
  const piece = arrivedAt(s.data.pieces, at);
  const title = `<p style="font-weight:600">${S.break.title}</p>`;
  if (!piece) return `<div class="stack" style="gap:2px">${title}<p class="small muted">${S.break.complete}</p></div>`;
  const name = castName(piece.kind);
  return `<div class="stack arrival">
    <button class="arrived" data-action="collection" aria-label="${S.collection.open}: ${name}">${dropPiece(piece.kind, { falls: at > seenUpTo(BREAK_PLACE) })}</button>
    <div>${title}<p class="small muted">${S.break.piece(name, piece.count)}</p>${openedNote(s)}</div>
  </div>`;
}

/** Right after the character that opened a new background or track: say so, once, in the break. */
function openedNote(s: Snapshot): string {
  const scene = justOpened(s.data.pieces);
  const track = trackJustOpened(s.data.pieces);
  const notes = [
    scene >= 0 ? S.pieces.opened(sceneData(scene).name) : '',
    track ? S.music.opened(S.music.tracks[track].name) : '',
  ];
  return notes.map((n) => (n ? `<p class="small opened">${n}</p>` : '')).join('');
}

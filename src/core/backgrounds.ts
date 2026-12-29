import { backgroundScene, openScenes } from './board.js';
import { DESIGNS, isDesign, type DesignId } from './poster.js';
import { sceneData, sceneIndex } from './scenes.js';
import type { AppData, Piece } from './types.js';

/**
 * Backgrounds are one list: first the two-colour designs, which come with Compaz, then the scenes, which open with
 * pieces earned. Exactly one is in use at a time, and it is the same in the popup, the pages and the screen.
 */

export const isBackground = (id: unknown): id is string => isDesign(id) || sceneIndex(id) >= 0;

export function openBackgrounds(pieces: readonly Piece[], all = false): string[] {
  return [...DESIGNS, ...openScenes(pieces, all).map((s) => sceneData(s).id)];
}

export type Background = { kind: 'design'; id: DesignId } | { kind: 'scene'; id: string; scene: number };

/** The background in use. A scene still closed here (chosen on another device) shows the first one meanwhile. */
export function activeBackground(data: Pick<AppData, 'pieces' | 'settings'>, all = false): Background {
  const { background } = data.settings;
  if (isDesign(background)) return { kind: 'design', id: background };
  const scene = backgroundScene(data, all);
  return { kind: 'scene', id: sceneData(scene).id, scene };
}

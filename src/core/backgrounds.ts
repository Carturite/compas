import { backgroundScene, openScenes } from './board.js';
import { DESIGNS, isDesign, type DesignId } from './poster.js';
import { sceneData, sceneIndex } from './scenes.js';
import type { AppData } from './types.js';

/**
 * Backgrounds are one list: first the two-colour designs, which come with Compaz, then the scenes, which open with
 * gifts. Exactly one is in use at a time, and it is the same in the popup, the pages and the screen.
 */

export const isBackground = (id: unknown): id is string => isDesign(id) || sceneIndex(id) >= 0;

export function openBackgrounds(data: Pick<AppData, 'pieces' | 'progress'>, all = false): string[] {
  return [...DESIGNS, ...openScenes(data, all).map((s) => sceneData(s).id)];
}

export type Background = { kind: 'design'; id: DesignId } | { kind: 'scene'; id: string; scene: number };

/** The background in use. A scene still closed here (chosen on another device) shows another open one, or the first design, meanwhile. */
export function activeBackground(data: Pick<AppData, 'pieces' | 'progress' | 'settings'>, all = false): Background {
  const { background } = data.settings;
  if (isDesign(background)) return { kind: 'design', id: background };
  const scene = backgroundScene(data, all);
  return scene < 0 ? { kind: 'design', id: DESIGNS[0]! } : { kind: 'scene', id: sceneData(scene).id, scene };
}

import type { AppData } from '../core/types.js';
import { DEV } from './build.js';

/**
 * True for local builds: every scene and piece is at hand. Store packages are built with it off, whatever the
 * store (Chrome adds an `update_url` to the manifest, Firefox does not, so the manifest alone cannot tell).
 */
export function isDevBuild(): boolean {
  return DEV && !('update_url' in chrome.runtime.getManifest());
}

/** Whether everything is at hand: in local builds, except while trying how it is to begin. */
export const opensAll = (data: Pick<AppData, 'trial'>): boolean => isDevBuild() && !data.trial;

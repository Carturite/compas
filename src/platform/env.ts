import { DEV } from './build.js';

/**
 * True for local builds: every scene and piece is at hand. Store packages are built with it off, whatever the
 * store (Chrome adds an `update_url` to the manifest, Firefox does not, so the manifest alone cannot tell).
 */
export function isDevBuild(): boolean {
  return DEV && !('update_url' in chrome.runtime.getManifest());
}

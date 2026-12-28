/** Full screen, always asked by a click or a key. The browser's own Esc leaves it too, whatever the page does. */
export const canFill = (): boolean => document.fullscreenEnabled;
export const isFull = (): boolean => document.fullscreenElement !== null;

export async function enterFull(): Promise<void> {
  try {
    if (canFill() && !isFull()) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  } catch {
    // Refused by the browser: the screen works the same inside its window.
  }
}

export async function leaveFull(): Promise<void> {
  try {
    if (isFull()) await document.exitFullscreen();
  } catch {
    // It was already leaving.
  }
}

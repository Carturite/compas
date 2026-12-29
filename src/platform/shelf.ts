/**
 * The pieces put away at the bottom of the screen, at hand for each scene. They stay in this browser, like the
 * figures: a piece that is not in a scene nor here is simply in the collection, so nothing can be lost.
 */
let KEY = 'compaz:a-mano';
/** A collection being tried has its own. */
export const shelfOfTrial = (trial: number): void => void (KEY = `compaz:a-mano:prueba:${trial}`);

function read(): Record<string, unknown> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function loadShelf(scene: string): string[] {
  const list = read()[scene];
  return Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : [];
}

export function saveShelf(scene: string, ids: readonly string[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...read(), [scene]: ids }));
  } catch {
    // Without storage they stay at hand while the page is open.
  }
}

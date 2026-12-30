/**
 * The clock that comes apart: the whole of it, then its two lines, then the words of the date, then each letter. Every
 * part is a place in the clock, not a drawing ("the first digit", "the third letter of the month"), so wherever it is
 * left it goes on telling the time. A part's id is its path: `hora/t/0`, `hora/f/3/2`. Pure; `screen/` measures and draws.
 */

export const CLOCK = 'hora';
/** The two lines: the time, and the date below. */
export const TIME = `${CLOCK}/t`;
export const DATE = `${CLOCK}/f`;

export interface Letter {
  path: string;
  char: string;
  /** Where it is in its line. */
  at: number;
}

/** The letters of the time go one by one; those of the date are first in words. Spaces are nobody. */
export function lettersOf(time: string, date: string): Letter[] {
  const out: Letter[] = [...time].map((char, at) => ({ path: `${TIME}/${at}`, char, at }));
  let word = 0;
  let n = 0;
  [...date].forEach((char, at) => {
    if (char === ' ') [word, n] = [word + 1, 0];
    else out.push({ path: `${DATE}/${word}/${n++}`, char, at });
  });
  return out;
}

/** Paths that a stored part can have. The longest word of a date is "segunda-feira,", with 14 letters. */
export const isPart = (id: unknown): id is string =>
  typeof id === 'string' && /^hora\/(t(\/[0-4])?|f(\/[0-3](\/(\d|1[0-3]))?)?)$/.test(id);

const parentOf = (path: string) => path.slice(0, path.lastIndexOf('/'));
export const isWithin = (path: string, unit: string): boolean => path === unit || path.startsWith(`${unit}/`);

/** Who carries a letter now: itself if it is loose, or the closest part around it that is. */
export function holderOf(path: string, loose: ReadonlySet<string>): string {
  let at = path;
  while (at !== CLOCK && !loose.has(at)) at = parentOf(at);
  return at;
}

/** What comes off part `id` when it is taken by the letter `path`: the biggest piece that is not all it has. Null when it is just one. */
export function pieceAt(id: string, path: string, letters: readonly Letter[], loose: ReadonlySet<string>): string | null {
  const mine = letters.filter((l) => holderOf(l.path, loose) === id);
  if (path === id || !mine.some((l) => l.path === path)) return null;
  const steps = path.slice(id.length + 1).split('/');
  for (let n = 1; n <= steps.length; n++) {
    const unit = [id, ...steps.slice(0, n)].join('/');
    if (mine.some((l) => !isWithin(l.path, unit))) return unit;
  }
  return null;
}

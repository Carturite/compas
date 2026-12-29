import type { AppData, Medals } from './types.js';

/**
 * Medals: compasses that keep a good moment. They are easy and never lost: the date of each one is stored when it
 * arrives, so nothing that changes later (another goal, an older history that is trimmed) takes it away.
 * None asks for days in a row, nor says what is missing. Pure, like the rest of core/.
 */

type Data = Pick<AppData, 'history' | 'progress' | 'settings'>;

const completed = (d: Data) => d.history.filter((r) => r.outcome === 'completed');

/** Whether any day reached the time wanted for a day, counted as in the popup. */
function metADay({ history, settings: { dailyMinutes } }: Data): boolean {
  if (!dailyMinutes) return false;
  const days = new Map<string, number>();
  for (const r of history) days.set(r.day, (days.get(r.day) ?? 0) + r.focusedMinutes);
  return [...days.values()].some((minutes) => minutes >= dailyMinutes);
}

/** In the order they are shown: three of each metal, those of the screen, and one for each track that comes in a gift. `recreo` and `obra` have no rule here: the end of a break and of a session give them. */
const RULES = {
  primera: (d) => completed(d).length >= 1,
  recreo: () => false,
  pantalla: (d) => d.progress.done.includes('acomodar'),
  dia: metADay,
  medida: (d) => completed(d).some((r) => r.profile === 'own'),
  tres: (d) => new Set(completed(d).map((r) => r.day)).size >= 3,
  profunda: (d) => completed(d).some((r) => r.profile === 'deep'),
  regalo: (d) => d.progress.given >= 1,
  diez: (d) => completed(d).length >= 10,
  piezas: (d) => d.progress.done.includes('piezas'),
  reloj: (d) => d.progress.done.includes('reloj'),
  obra: () => false,
  jardin: (d) => 'jardin' in d.progress.tracks,
  caja: (d) => 'caja' in d.progress.tracks,
  telon: (d) => 'telon' in d.progress.tracks,
} satisfies Record<string, (d: Data) => boolean>;

export type MedalId = keyof typeof RULES;
export const MEDALS = Object.keys(RULES) as MedalId[];

/** The date of the ones that come from before there were medals: they are in the collection, without being announced. */
const BEFORE = 1;

function earn(medals: Medals, data: Data, at: number): Medals {
  const fresh = MEDALS.filter((id) => !(id in medals) && RULES[id](data));
  return fresh.length ? { ...medals, ...Object.fromEntries(fresh.map((id) => [id, data.progress.tracks[id] === 0 ? BEFORE : at])) } : medals;
}

/** Gives the ones that are due. Never in the middle of a session. */
export function giveMedals(data: AppData, now: number): AppData {
  if (data.state.kind === 'focus' || data.state.kind === 'waiting') return data;
  const medals = earn(data.medals, data, now);
  return medals === data.medals ? data : { ...data, medals };
}

/** A break enjoyed until its end has its own. */
export const rested = (medals: Medals, at: number): Medals => ('recreo' in medals ? medals : { ...medals, recreo: at });
/** A session completed over a design arranged by the person. */
export const composed = (medals: Medals, at: number): Medals => ('obra' in medals ? medals : { ...medals, obra: at });

/** What was already deserved by data from before there were medals. */
export const medalsFrom = (data: Data): Medals => earn({}, data, BEFORE);

/** Validates what was stored or came from another device. Null when there is nothing. */
export function normalizeMedals(raw: unknown): Medals | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const from = raw as Record<string, unknown>;
  return Object.fromEntries(
    MEDALS.flatMap((id) => {
      const at = from[id];
      return typeof at === 'number' && Number.isFinite(at) && at > 0 ? [[id, at]] : [];
    }),
  );
}

/** Joins what two devices have, each medal with its first date. */
export function joinMedals(a: Medals, b: Medals): Medals {
  const all = { ...a };
  for (const id of MEDALS) if (b[id]) all[id] = Math.min(b[id], a[id] ?? b[id]);
  return normalizeMedals(all)!;
}

/** The ones that arrived after a moment, the first ones first. Those from before the medals are not news. */
export const medalsSince = (medals: Medals, at: number): MedalId[] =>
  MEDALS.filter((id) => (medals[id] ?? 0) > Math.max(at, BEFORE)).sort((a, b) => medals[a]! - medals[b]!);

export const newestMedal = (medals: Medals): number => Math.max(0, ...Object.values(medals));

/** Development only: all of them, to see them. */
export const allMedals = (data: AppData, now: number): AppData => ({
  ...data,
  medals: { ...Object.fromEntries(MEDALS.map((id) => [id, now])), ...data.medals },
});

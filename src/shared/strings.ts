import { castName, sceneData, sceneIndex, type CastId } from '../core/scenes.js';
import { EN } from './strings.en.js';
import { ES, type Strings } from './strings.es.js';
import { FR } from './strings.fr.js';
import { PT } from './strings.pt.js';

/**
 * All interface text, in the language of the browser. Another language is another `strings.<id>.ts`, listed here, and
 * its `public/_locales/<id>/messages.json` (Portuguese has two there: the stores only know pt_BR and pt_PT).
 */
const LANGUAGES: Record<string, Strings> = { es: ES, en: EN, fr: FR, pt: PT };

/** es-CL and es-419 read the Spanish one; whoever has none here, the English one. */
export const S: Strings = LANGUAGES[chrome.i18n.getUILanguage().toLowerCase().split('-')[0]!] ?? EN;

export const sceneTitle = (id: string): string => S.scenes[id] ?? sceneData(sceneIndex(id)).name;
export const castTitle = (kind: CastId): string => S.cast[kind] ?? castName(kind);

/** The page tells its language, for screen readers and hyphens, and its name. */
export function namePage(name = ''): void {
  document.documentElement.lang = S.lang;
  document.title = name ? `${S.appName} · ${name.toLowerCase()}` : S.appName;
}

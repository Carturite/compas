import type { TrackId } from '../core/music.js';

/** One stroke for every icon: the popup menu and the white points of the screen. */
export const icon = (d: string) => `<svg class="icon" viewBox="0 0 20 20" aria-hidden="true">${d}</svg>`;

export const BANDS = icon('<path d="M2 6l16 3M2 11l16 3"/>');
export const SCREEN = icon('<rect x="2.500" y="3.500" width="15" height="10.500" rx="3"/><path d="M7.500 17h5"/>');
export const LOCK = icon('<rect x="4" y="9" width="12" height="8.500" rx="2.600"/><path d="M6.800 9V6.300a3.200 3.200 0 0 1 6.400 0V9M10 12.500v1.500"/>');
export const CLOCK = icon('<circle cx="10" cy="10" r="7"/><path d="M10 6v4l3 2"/>');
export const RING = icon('<path d="M13 4a6.700 6.700 0 1 0 3 3"/>');
export const PAUSE = icon('<path d="M7.500 5v10M12.500 5v10"/>');
export const PLAY = icon('<path d="M7 4.800v10.400l8-5.200z"/>');
export const SYNC = icon('<path d="M4 8.500a6.300 6.300 0 0 1 11.500-2M16 11.500a6.300 6.300 0 0 1-11.500 2M15.800 3v3.700h-3.700M4.200 17v-3.700h3.700"/>');
/** The two colours in use, half and half. */
export const HALVES = '<svg class="icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3a7 7 0 0 1 0 14z" style="fill:var(--paper)"/><path d="M10 3a7 7 0 0 0 0 14z" style="fill:var(--ink)"/><circle cx="10" cy="10" r="7"/></svg>';
/** Only one of them. */
export const ONE = (tone: 'ink' | 'paper'): string =>
  `<svg class="icon" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7" style="fill:var(--${tone})"/></svg>`;
export const CLOSE = icon('<path d="M6 6l8 8M14 6l-8 8"/>');
export const HEART = icon('<path d="M10 16.500C5.500 13.300 3 10.700 3 7.800A3.600 3.600 0 0 1 10 6.600 3.600 3.600 0 0 1 17 7.800c0 2.900-2.500 5.500-7 8.700z"/>');
export const MAIL = icon('<rect x="2.500" y="4.500" width="15" height="11" rx="2.600"/><path d="M3.500 6.500 10 11l6.500-4.500"/>');
export const PLUS = icon('<path d="M10 4.500v11M4.500 10h11"/>');
export const BOOK = icon('<path d="M10 5c-2-1.500-4.500-1.500-7-1v11c2.500-.5 5-.5 7 1 2-1.500 4.500-1.500 7-1V4c-2.500-.5-5-.5-7 1zM10 5v11"/>');
export const MEDAL = icon('<circle cx="10" cy="12.500" r="4.500"/><path d="M7.500 8.500 5 3h3.500L10 6.500 11.500 3H15l-2.500 5.500"/>');
export const SPEAKER = icon('<path d="M3 8v4h2.800L10 15.500v-11L5.800 8zM13 7.500a3.500 3.500 0 0 1 0 5M15.300 5a7 7 0 0 1 0 10"/>');
export const NOTE = icon('<path d="M8 15V4.500l8-1.500v10.500"/><circle cx="5.800" cy="15" r="2.200"/><circle cx="13.800" cy="13.500" r="2.200"/>');
export const TUNE = icon('<path d="M3 6.500h7M16 6.500h1M3 13.500h1M10 13.500h7"/><circle cx="13" cy="6.500" r="2.500"/><circle cx="7" cy="13.500" r="2.500"/>');
export const BACK = icon('<path d="M4 9a6.5 6.5 0 1 1 1.6 5.4M4 4v5h5"/>');

/** One for each background, by id: figures for the two-colour designs; a picnic basket, a tent and masks for the scenes. */
export const BACKGROUND_ICONS: Record<string, string> = {
  franjas: BANDS,
  circulos: icon('<circle cx="7.5" cy="11.5" r="4.5"/><circle cx="14" cy="7" r="3"/>'),
  arcos: icon('<path d="M3 15a7 7 0 0 1 14 0M7 15a3 3 0 0 1 6 0"/>'),
  rayos: icon('<path d="M3 10L17 4M3 10l14 6"/>'),
  jardin: icon('<path d="M2.800 9h14.400l-1.700 8h-11zM5.800 9a4.200 5.500 0 0 1 8.400 0M8 12v2.200M12 12v2.200"/>'),
  circo: icon('<path d="M10 5V1.800l3 1.200-3 1.200M10 5C8.500 7.800 5.500 9.300 2.500 10c0 2 2.800 2 3.750 0 .95 2 2.800 2 3.750 0 .95 2 2.800 2 3.750 0 .95 2 3.750 2 3.750 0C14.500 9.300 11.500 7.800 10 5M4.300 12v5.500h11.400V12M10 12v5.500"/>'),
  teatro: icon('<path d="M2.500 4c2.500 1 5.500 1 8 0v5c0 3-1.800 4.900-4 5.500-2.200-.6-4-2.500-4-5.500zM4.700 7.500h.6M7.700 7.500h.6M4.800 10.500c1 1 2.400 1 3.400 0M13 6.300c1.500.2 3.100 0 4.500-.6v5.500c0 3-1.700 4.800-3.800 5.300-1.200-.3-2.300-1-3-2M12.300 13.500c.9-.8 1.900-.8 2.700-.1"/>'),
};

/** One for each track: a drop, a little box with its crank, a curtain, a compass needle and a wave. */
export const TRACK_ICONS: Record<TrackId, string> = {
  jardin: icon('<path d="M10 2.800c3 3.700 5 6.200 5 8.700a5 5 0 0 1-10 0c0-2.500 2-5 5-8.700zM10 13.800a2.300 2.300 0 0 1-2.300-2.300"/>'),
  caja: icon('<path d="M3 9.500h11v7H3zM3 9.500l1.500-5h8l1.500 5M14 13h3v-2.500M6.500 13h4"/>'),
  telon: icon('<path d="M2.500 3.500h15M4 3.500v13c3-1.500 5-6 5-13M16 3.500v13c-3-1.500-5-6-5-13"/>'),
  norte: icon('<path d="M10 2.500l3 7.500-3 7.500L7 10zM7 10h6"/>'),
  marea: icon('<path d="M2 8c1.300-2 2.700-2 4 0s2.700 2 4 0 2.700-2 4 0 2.700 2 4 0M2 13.500c1.300-2 2.700-2 4 0s2.700 2 4 0 2.700-2 4 0 2.700 2 4 0"/>'),
};

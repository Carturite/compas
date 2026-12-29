/** One stroke for every icon: the popup menu and the white points of the screen. */
export const icon = (d: string) => `<svg class="icon" viewBox="0 0 20 20" aria-hidden="true">${d}</svg>`;

export const BANDS = icon('<path d="M2 6l16 3M2 11l16 3"/>');
export const BOOK = icon('<path d="M10 5c-2-1.500-4.500-1.500-7-1v11c2.500-.5 5-.5 7 1 2-1.500 4.500-1.500 7-1V4c-2.500-.5-5-.5-7 1zM10 5v11"/>');
export const NOTE = icon('<path d="M8 15V4.500l8-1.500v10.500"/><circle cx="5.800" cy="15" r="2.200"/><circle cx="13.800" cy="13.500" r="2.200"/>');
export const TUNE = icon('<path d="M3 6.500h7M16 6.500h1M3 13.500h1M10 13.500h7"/><circle cx="13" cy="6.500" r="2.500"/><circle cx="7" cy="13.500" r="2.500"/>');
export const BACK = icon('<path d="M4 9a6.5 6.5 0 1 1 1.6 5.4M4 4v5h5"/>');
export const ARRANGE = icon('<path d="M10 3v14M3 10h14M8 5l2-2 2 2M8 15l2 2 2-2M5 8l-2 2 2 2M15 8l2 2-2 2"/>');

/** One for each background, by id: figures for the two-colour designs; a dancer, a tent and masks for the scenes. */
export const BACKGROUND_ICONS: Record<string, string> = {
  franjas: BANDS,
  circulos: icon('<circle cx="7.5" cy="11.5" r="4.5"/><circle cx="14" cy="7" r="3"/>'),
  arcos: icon('<path d="M3 15a7 7 0 0 1 14 0M7 15a3 3 0 0 1 6 0"/>'),
  rayos: icon('<path d="M3 10L17 4M3 10l14 6"/>'),
  jardin: icon('<circle cx="10.5" cy="3.6" r="1.700"/><path d="M10.300 6.800L9.500 11.500M4.500 5.500l5.700 2.300 5.300-3.800M9.500 11.500L6 17.500M9.500 11.500l5 1-1.300 4"/>'),
  circo: icon('<path d="M10 5V1.800l3 1.200-3 1.200M10 5C8.500 7.800 5.500 9.300 2.500 10c0 2 2.800 2 3.750 0 .95 2 2.800 2 3.750 0 .95 2 2.800 2 3.750 0 .95 2 3.750 2 3.750 0C14.500 9.300 11.500 7.800 10 5M4.300 12v5.500h11.400V12M10 12v5.500"/>'),
  teatro: icon('<path d="M2.500 4c2.500 1 5.500 1 8 0v5c0 3-1.800 4.900-4 5.500-2.200-.6-4-2.500-4-5.500zM4.700 7.500h.6M7.700 7.500h.6M4.800 10.500c1 1 2.400 1 3.400 0M13 6.300c1.500.2 3.100 0 4.500-.6v5.500c0 3-1.700 4.800-3.800 5.300-1.200-.3-2.300-1-3-2M12.300 13.500c.9-.8 1.900-.8 2.700-.1"/>'),
};

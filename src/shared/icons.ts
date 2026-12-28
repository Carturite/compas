/** One stroke for every icon: the popup menu and the white points of the screen. */
export const icon = (d: string) => `<svg class="icon" viewBox="0 0 20 20" aria-hidden="true">${d}</svg>`;

export const BANDS = icon('<path d="M2 6l16 3M2 11l16 3"/>');
export const BOOK = icon('<path d="M10 5c-2-1.500-4.500-1.500-7-1v11c2.500-.5 5-.5 7 1 2-1.500 4.500-1.500 7-1V4c-2.500-.5-5-.5-7 1zM10 5v11"/>');
export const NOTE = icon('<path d="M8 15V4.500l8-1.500v10.500"/><circle cx="5.800" cy="15" r="2.200"/><circle cx="13.800" cy="13.500" r="2.200"/>');
export const TUNE = icon('<path d="M3 6.500h7M16 6.500h1M3 13.500h1M10 13.500h7"/><circle cx="13" cy="6.500" r="2.500"/><circle cx="7" cy="13.500" r="2.500"/>');

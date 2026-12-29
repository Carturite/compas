/**
 * The two colours of Compaz, chosen by each person and the same in every window. Here only which ones there are:
 * the colours themselves are in shared/base.css, one block per palette. The last one is the dark one.
 */
export const PALETTES = ['azul', 'morado', 'verde', 'negro'] as const;
export type PaletteId = (typeof PALETTES)[number];

export const isPalette = (id: unknown): id is PaletteId => PALETTES.some((p) => p === id);

/** The one after this, going around. */
export const nextPalette = (id: PaletteId): PaletteId => PALETTES[(PALETTES.indexOf(id) + 1) % PALETTES.length]!;

/**
 * Over a scene there is no paper: the clock and the compass are of one flat colour, any of the eight. It is always one
 * of the two of the palette, so changing to a two-colour design leaves the pair it belongs to.
 */
export type Tone = 'ink' | 'paper';
export const nextColour = (palette: PaletteId, tone: Tone): { palette: PaletteId; tone: Tone } =>
  tone === 'ink' ? { palette, tone: 'paper' } : { palette: nextPalette(palette), tone: 'ink' };

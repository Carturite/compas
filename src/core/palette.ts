/**
 * The two colours of Compaz, chosen by each person and the same in every window. Here only which ones there are:
 * the colours themselves are in shared/base.css, one block per palette. The last one is the dark one.
 */
export const PALETTES = ['azul', 'morado', 'verde', 'negro'] as const;
export type PaletteId = (typeof PALETTES)[number];

export const isPalette = (id: unknown): id is PaletteId => PALETTES.some((p) => p === id);

/** The one after this, going around. */
export const nextPalette = (id: PaletteId): PaletteId => PALETTES[(PALETTES.indexOf(id) + 1) % PALETTES.length]!;

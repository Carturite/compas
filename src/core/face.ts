/**
 * The typeface of the clock and its date on the screen, chosen by each person. Here only which ones there are, and how
 * each is asked for: the files are in public/fuentes/ and screen.css declares them. `sistema` is the one of the computer.
 */
export const FACES = ['sistema', 'pixel', 'redonda', 'clasica', 'cartel'] as const;
export type FaceId = (typeof FACES)[number];

/** The family of each one, and its only weight for the time and for the line below. */
export const FACE_FONTS: Record<FaceId, { family: string; time: number; line: number }> = {
  sistema: { family: 'system-ui, sans-serif', time: 500, line: 600 },
  pixel: { family: '"Pixelify Sans"', time: 500, line: 500 },
  redonda: { family: 'Fredoka', time: 500, line: 500 },
  clasica: { family: 'Fraunces', time: 500, line: 500 },
  cartel: { family: 'Limelight', time: 400, line: 400 },
};

export const isFace = (id: unknown): id is FaceId => FACES.some((f) => f === id);

/** The one after this, going around. */
export const nextFace = (id: FaceId): FaceId => FACES[(FACES.indexOf(id) + 1) % FACES.length]!;

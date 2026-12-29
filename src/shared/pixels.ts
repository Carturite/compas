/** Little pixel drawings: one letter per pixel, each with its colour; anything else is empty. */
export function pixels(rows: readonly string[], colours: Record<string, string>, x = 0, y = 0): string {
  return rows
    .flatMap((row, j) =>
      [...row.matchAll(/(\S)\1*/g)].map((run) =>
        colours[run[1]!] ? `<rect x="${x + run.index}" y="${y + j}" width="${run[0].length}" height="1" fill="${colours[run[1]!]}"/>` : '',
      ),
    )
    .join('');
}

/** The colours of the pride flag, in its order and in pastel: the bar, the light of its gift and their sparks. */
export const BRIGHT = ['#f49aa2', '#f9bd8f', '#f7e39a', '#a3d9b1', '#9dc3f5', '#c8aee8'] as const;

const BOX = { o: 'var(--night)', a: '#f0697f', b: '#c94a68', c: '#f8c84e', d: '#e0a52e' };
const LID = ['  ooo  ooo  ', ' occco ccco ', ' oo occo oo ', 'oooooooooooo', 'oaaaaccaaaao', 'oooooooooooo'];
const BODY = [' oaaaccaaao ', ' oaaaccaaao ', ' oaaaccaaao ', ' obbbddbbbo ', ' obbbddbbbo ', ' oooooooooo '];

/** The gift, 12 by 12 pixels, with its lid apart so it can open. */
export const giftBox = (x = 0, y = 0): string =>
  `<g class="lid">${pixels(LID, BOX, x, y)}</g><g>${pixels(BODY, BOX, x, y + 6)}</g>`;

/** A pixel burst, 32 by 32, that comes out behind the gift when it opens: one ray of each colour, twice. */
export const rays = (): string =>
  Array.from({ length: BRIGHT.length * 2 }, (_, i) => {
    const angle = (i * Math.PI) / BRIGHT.length;
    return [8, 9.5, 11, 12.5, 14]
      .map((far, n) => `<rect x="${Math.round(15.5 + Math.cos(angle) * far)}" y="${Math.round(15.5 + Math.sin(angle) * far)}" width="1" height="1" fill="${BRIGHT[i % BRIGHT.length]}" style="--n:${n}"/>`)
      .join('');
  }).join('');

const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const isCalm = (): boolean => calm.matches;

/** Square sparks that jump out of a point of `host` and fall. */
export function sparks(host: HTMLElement, x: number, y: number, many: number, far = 14): void {
  if (isCalm()) return;
  for (let i = 0; i < many; i++) {
    const spark = document.createElement('i');
    spark.className = 'spark';
    const side = (Math.random() - 0.5) * 2;
    spark.style.cssText = `left:${x}px;top:${y}px;background:${BRIGHT[Math.floor(Math.random() * BRIGHT.length)]};--x:${Math.round(side * far)}px;--up:${-Math.round((0.4 + Math.random() * 0.6) * far)}px`;
    spark.addEventListener('animationend', () => spark.remove());
    host.append(spark);
  }
}

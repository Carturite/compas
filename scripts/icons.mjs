// Generates every icon from the logo, public/icons/brujula.svg. Run once: `node scripts/icons.mjs` (needs `sharp`).
// <state>-<size>.png: the compass alone, in the color of each state, for the toolbar.
// marca-<size>.png: the compass in two tones on its tile, for the store, the extensions page and the tabs.
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const sharp = require(process.env.SHARP_PATH ?? 'sharp');

const logo = readFileSync('public/icons/brujula.svg', 'utf8');
const shapes = logo.replace(/<\/?svg[^>]*>/g, '');
const wrap = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">${inner}</svg>`;
const inColor = (color) => shapes.replaceAll('#000', color);

// Blue and coral a bit apart from the ones of the pages, so they read on light and dark toolbars alike.
// The badge uses the same ones (BADGE_COLORS in src/background/service-worker.ts).
const states = { idle: '#8a8f98', focus: '#4a7fee', break: '#e36b64', waiting: '#7d92d4' };
const icons = Object.fromEntries(Object.entries(states).map(([name, color]) => [name, wrap(inColor(color))]));
icons.marca = wrap(
  `<rect x="6" y="6" width="116" height="116" rx="28" fill="#ffb0ab"/>
  <g transform="translate(64 64) scale(0.86) translate(-65 -63)">${inColor('#2563d9')}</g>`,
);

mkdirSync('public/icons', { recursive: true });
for (const [name, svg] of Object.entries(icons)) {
  for (const size of [16, 32, 48, 128]) {
    await sharp(Buffer.from(svg), { density: 288 }).resize(size, size).png().toFile(`public/icons/${name}-${size}.png`);
  }
}
console.log('icons ok');

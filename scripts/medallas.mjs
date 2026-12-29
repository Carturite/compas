// Draws the medals: public/medallas/<id>.png, compasses in pixel art with the brass, velvet and dark outlines of the
// scenes. Run it after changing something here: `node scripts/medallas.mjs`. No dependencies. A drawing made by hand
// replaces its file and nothing else changes (docs/05-escenas.md, "Medallas").
import { mkdirSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

const N = 80;
const OUTLINE = [43, 24, 22];
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/** From shadow to light. */
const METAL = {
  bronce: ['#4a2016', '#7a3a22', '#a85a32', '#cf8048', '#eba96a', '#ffdcab'],
  plata: ['#363c52', '#5a647e', '#8792aa', '#b1bccd', '#d8e0ea', '#ffffff'],
  oro: ['#61350f', '#94591a', '#c98524', '#eeb23a', '#ffd968', '#fff6c4'],
};
const VELVET = {
  verde: ['#12352f', '#1b4d42', '#286655'],
  rojo: ['#4d1420', '#75202d', '#9a3239'],
  azul: ['#1a2850', '#273c74', '#3b5796'],
};
/** What each one is about, on the little shield at its foot. */
const MOTIF = {
  primera: ['..#.....#..', '.###...###.', '.####.####.', '..###.###..', '...##.##...', '....###....', '.....#.....', '.....#.....', '.....#.....'],
  recreo: ['...#..#....', '..#..#.....', '...#..#....', '...........', '.########..', '.##########', '.########.#', '.##########', '..######...', '...........', '.########..'],
  pantalla: ['###########', '#.........#', '#..#......#', '#.###..#..#', '#######.###', '###########', '....###....', '..#######..'],
  dia: ['.....#.....', '.#...#...#.', '..#.....#..', '....###....', '...#####...', '##.#####.##', '...#####...', '....###....', '..#.....#..', '.#...#...#.', '.....#.....'],
  medida: ['.#########.', '..#.....#..', '..#.###.#..', '...#.#.#...', '....#.#....', '.....#.....', '....#.#....', '...#.#.#...', '..#.###.#..', '..#######..', '.#########.'],
  tres: ['.....#.....', '....###....', '...#####...', '....###....', '..#..#..#..', '.###...###.', '#####.#####', '.###...###.', '..#.....#..'],
  profunda: ['...####....', '..###....#.', '.###....###', '.###.....#.', '.###.......', '.####....#.', '..########.', '...######..', '.....##....'],
  regalo: ['..##...##..', '.#..#.#..#.', '..#######..', '###########', '####...####', '...........', '.###.#.###.', '.###.#.###.', '.###.#.###.', '.###.#.###.'],
  diez: ['.....#.....', '....###....', '....###....', '###########', '.#########.', '..#######..', '..#######..', '.####.####.', '.##.....##.'],
  piezas: ['.........##', '........##.', '..###..##..', '.##....#...', '##.........', '##.......##', '##.......##', '.##.....##.', '..#######..', '....###....'],
  reloj: ['..#....###.', '.##......#.', '..#....###.', '..#....#...', '.###...###.', '...........', '.#..#......', '.##.#..###.', '.#.##..#.#.', '.#..#..###.'],
  obra: ['...######..', '.#####..#..', '.#####..#..', '######.....', '######.....', '######.....', '.#####..#..', '.#####..#..', '...######..'],
  jardin: ['.....#.....', '....###....', '....###....', '...#####...', '..#######..', '..##.####..', '..##.####..', '..###.###..', '...#####...'],
  caja: ['...#######.', '...#######.', '...#.....#.', '...#.....#.', '...#.....#.', '.###...###.', '####..####.', '.##....##..'],
  telon: ['###########', '###########', '####...####', '###.....###', '##.......##', '##.......##', '.#.......#.', '##.......##', '##.......##'],
};
const MEDALS = {
  primera: ['bronce', 'verde'], recreo: ['bronce', 'azul'], pantalla: ['bronce', 'rojo'],
  dia: ['plata', 'azul'], medida: ['plata', 'rojo'], tres: ['plata', 'verde'],
  profunda: ['oro', 'azul'], regalo: ['oro', 'rojo'], diez: ['oro', 'verde'],
  piezas: ['bronce', 'verde'], reloj: ['plata', 'azul'], obra: ['oro', 'azul'],
  jardin: ['bronce', 'azul'], caja: ['plata', 'rojo'], telon: ['oro', 'rojo'],
};

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** A light from 0 to 1 as one of the colours, with a touch of dither where two meet. */
function shade(ramp, light, x, y) {
  const at = light * ramp.length - 0.5 + (BAYER[(y % 4) * 4 + (x % 4)] / 16 - 0.5) * 0.45;
  return hex(ramp[Math.max(0, Math.min(ramp.length - 1, Math.round(at)))]);
}

const [CX, CY, R, W] = [38, 39, 27, 6.2];
/** The way out of the ring, up and to the right, where the needle points. */
const OPEN = -Math.PI / 4;
const HALF = 0.36;

function draw([metal, velvet], motif) {
  const px = new Map();
  const put = (x, y, c) => px.set(y * N + x, c);
  const ramp = METAL[metal];
  const outlined = (cells) => {
    for (const [x, y] of cells)
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) put(x + dx, y + dy, OUTLINE);
    for (const [x, y, c] of cells) put(x, y, c);
  };
  const all = (f) => {
    const cells = [];
    for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
      const c = f(x, y);
      if (c) cells.push([x, y, c]);
    }
    outlined(cells);
  };
  const gap = (x, y) => Math.abs(Math.atan2(Math.sin(Math.atan2(y - CY, x - CX) - OPEN), Math.cos(Math.atan2(y - CY, x - CX) - OPEN)));

  // Velvet inside, darker below the rim, with the marks of a dial.
  all((x, y) => {
    const d = Math.hypot(x - CX, y - CY);
    if (d > R - W + 1) return null;
    const a = Math.atan2(y - CY, x - CX);
    const mark = Math.abs(a / (Math.PI / 4) - Math.round(a / (Math.PI / 4))) * d < 1 && d > 15 && d < 18;
    if (mark) return hex(ramp[3]);
    return shade(VELVET[velvet], 0.5 - (y - CY + x - CX) / 90 - Math.max(0, d - 14) / 14, x, y);
  });
  // The ring: a round bar of metal with rounded ends, lit from above on the left.
  const ends = [OPEN - HALF, OPEN + HALF].map((a) => [CX + R * Math.cos(a), CY + R * Math.sin(a)]);
  all((x, y) => {
    let [ox, oy] = [x - CX, y - CY];
    const d = Math.hypot(ox, oy);
    [ox, oy] = [ox - (ox / d) * R, oy - (oy / d) * R];
    if (gap(x, y) < HALF) {
      const [ex, ey] = ends.sort((a, b) => Math.hypot(x - a[0], y - a[1]) - Math.hypot(x - b[0], y - b[1]))[0];
      [ox, oy] = [x - ex, y - ey];
    }
    const off = Math.hypot(ox, oy);
    if (!(off <= W)) return null;
    const [nx, ny] = [ox / W, oy / W];
    const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    // A fine groove along the middle, and a stud every so often, like the brass of the circus.
    const a = Math.atan2(y - CY, x - CX);
    const k = Math.round((a - OPEN) / (Math.PI / 6));
    const [sx, sy] = [x - CX - R * Math.cos(OPEN + (k * Math.PI) / 6), y - CY - R * Math.sin(OPEN + (k * Math.PI) / 6)];
    const stud = Math.hypot(sx, sy);
    if (k !== 0 && stud < 2.4) return shade(ramp, 0.75 - (sx + sy) * 0.14, x, y);
    if (k !== 0 && stud < 3.4) return hex(ramp[0]);
    const groove = Math.abs(off - 4) < 0.6 ? 0.16 : 0;
    return shade(ramp, 0.16 + 0.74 * Math.max(0, -0.55 * nx - 0.6 * ny + 0.58 * nz) - groove, x, y);
  });
  // The needle leaves through the opening: always a way out. Two facets on each half.
  const u = [Math.cos(OPEN), Math.sin(OPEN)];
  const needle = (from, to, wide, tones) => all((x, y) => {
    const [dx, dy] = [x - CX, y - CY];
    const along = dx * u[0] + dy * u[1];
    const across = -dx * u[1] + dy * u[0];
    const t = (along - from) / (to - from);
    if (t < 0 || t > 1 || Math.abs(across) > wide * (1 - t)) return null;
    return hex(tones[across < 0 ? 0 : 1]);
  });
  needle(0, -22, 6, [ramp[2], ramp[1]]);
  needle(0, 41, 6.5, ['#fff3dc', '#e8c9a0']);
  all((x, y) => (Math.hypot(x - CX, y - CY) < 3.2 ? shade(ramp, 0.62 - (x - CX + y - CY) * 0.1, x, y) : null));
  // The shield at its foot.
  const [SX, SY] = [CX, 65];
  const side = (y) => (y < SY + 2 ? 10 : 10 - (y - SY - 2) * 0.95);
  const inside = (x, y, m) => y >= SY - 10 + m && Math.abs(x - SX) <= side(y + m) - m && y <= SY + 12 - m;
  all((x, y) => {
    if (!inside(x, y, 0)) return null;
    if (!inside(x, y, 2)) return shade(ramp, 0.78 - (x - SX) / 45 - (y - SY) / 40, x, y);
    return hex(VELVET[velvet][y < SY - 2 ? 1 : 0]);
  });
  const top = SY - 1 - Math.ceil(motif.length / 2);
  motif.forEach((row, j) => [...row].forEach((c, i) => c === '#' && put(SX - 5 + i, top + j, hex(ramp[j < motif.length / 2 ? 5 : 4]))));
  return px;
}

function png(px) {
  const raw = Buffer.alloc(N * (N * 4 + 1));
  for (const [at, [r, g, b]] of px) raw.set([r, g, b, 255], Math.floor(at / N) * (N * 4 + 1) + 1 + (at % N) * 4);
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body) >>> 0, body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(N, 0);
  head.writeUInt32BE(N, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

mkdirSync('public/medallas', { recursive: true });
for (const [id, look] of Object.entries(MEDALS)) writeFileSync(`public/medallas/${id}.png`, png(draw(look, MOTIF[id])));
console.log('medallas ok');

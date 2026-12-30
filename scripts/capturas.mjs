// Pictures for the stores, from the real extension: opens the package of paquetes/ in a Chrome of its own (temporary
// profile, no window), fills it with an example collection and writes tienda/imagenes/<lang>/captura-N.png, 1280 × 800.
// Run `npm run package` first. Needs Google Chrome; CHROME=/path/to/chrome if it is somewhere else.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const PACKAGE = resolve('paquetes', `compaz-${version}-chrome`);
/** Another folder instead of tienda/imagenes, to look before keeping them. */
const OUT = process.argv[2] ?? 'tienda/imagenes';

const WORDS = {
  es: [
    ['Un rato para concentrarte', 'La pantalla queda en calma. La salida, siempre a la vista.'],
    ['Un clic y empiezas', 'Sesiones de 25, 50 o 90 minutos, o a tu medida, siempre con su recreo.'],
    ['Lo que distrae puede esperar', 'Los sitios que eliges vuelven solos al terminar.'],
    ['Cada sesión trae una pieza', 'Una colección que solo crece: sin rachas y sin comparaciones.'],
    ['Una pantalla que compones tú', 'Mueve, gira y desarma las figuras a tu gusto.'],
  ],
  en: [
    ['A while to focus', 'The screen stays calm. The way out, always in sight.'],
    ['One click and you begin', 'Sessions of 25, 50 or 90 minutes, or your own, always with a break.'],
    ['Distractions can wait', 'The sites you choose come back by themselves when you finish.'],
    ['Every session brings a piece', 'A collection that only grows: no streaks, no comparisons.'],
    ['A screen you compose', 'Move, turn and take the figures apart as you like.'],
  ],
  'pt-BR': [
    ['Um tempo para se concentrar', 'A tela fica calma. A saída, sempre à vista.'],
    ['Um clique e você começa', 'Sessões de 25, 50 ou 90 minutos, ou sob medida, sempre com sua pausa.'],
    ['O que distrai pode esperar', 'Os sites que você escolhe voltam sozinhos ao terminar.'],
    ['Cada sessão traz uma peça', 'Uma coleção que só cresce: sem sequências e sem comparações.'],
    ['Uma tela que você compõe', 'Mova, gire e desmonte as figuras do seu jeito.'],
  ],
  fr: [
    ['Un moment pour te concentrer', 'L’écran reste calme. La sortie, toujours visible.'],
    ['Un clic et tu commences', 'Des séances de 25, 50 ou 90 minutes, ou sur mesure, toujours avec leur pause.'],
    ['Les distractions peuvent attendre', 'Les sites que tu choisis reviennent tout seuls à la fin.'],
    ['Chaque séance apporte une pièce', 'Une collection qui ne fait que grandir : ni séries, ni comparaisons.'],
    ['Un écran que tu composes', 'Déplace, tourne et démonte les figures à ton goût.'],
  ],
};

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** Who is in the garden, on which cell (and floor), and who waits in the collection. */
const GARDEN = [
  ['teatro-cierva-arpa', 2, 1], ['2-07', 4, 2], ['1-10', 6, 2], ['teatro-zorro-laud', 1, 2], ['1-14', 5, 4], ['2-13', 4, 4],
  ['1-16', 2, 4], ['teatro-conejo-violin', 3, 3], ['1-04', 6, 4], ['teatro-buho-cantor', 7, 1], ['1-08', 1, 1, 1], ['1-12', 3, 1, 1], ['teatro-oso-contrabajo', 4, 1, 1],
  ['1-05'], ['1-07'], ['1-09'], ['1-11'], ['1-13'], ['1-15'], ['1-19'], ['2-04'], ['2-10'], ['teatro-rana-peregrina'], ['teatro-leon-rey'], ['teatro-sapo-mago'], ['circo-tucan'],
];

/** Runs inside a page of the extension: an example collection and the state each picture needs. */
async function seed({ background, state, move, settings }, garden) {
  const [config, poster, store] = await Promise.all(['core/config', 'core/poster', 'platform/poster'].map((m) => import(`/${m}.js`)));
  const now = Date.now();
  const data = config.createInitialData();
  data.pieces = garden.map(([kind, x, y, floor], i) => ({
    id: `p${i}`, kind, earnedAt: now - (40 - i) * 5_000_000,
    spots: y === undefined ? [] : [{ x, y, flip: false, z: i + 1, ...(floor && { floor }) }],
  }));
  const day = new Date(now - new Date(now).getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  data.history = [{ at: now - 3_600_000, day, outcome: 'completed', profile: 'gentle', focusedMinutes: 50 }];
  data.progress = { ...data.progress, since: now - 87_000_000, given: 2, scenes: { jardin: 1, teatro: 2 }, tracks: {} };
  Object.assign(data.settings, { dailyMinutes: 120, background, syncEnabled: false, ...settings });
  const at = { startedAt: now - 7 * 60_000, endsAt: now + 18 * 60_000 - 2000 };
  if (state === 'focus') data.state = { kind: 'focus', ...at, profile: 'gentle', focus: 25, rest: 5 };
  if (state === 'break') data.state = { kind: 'break', startedAt: now, endsAt: now + 5 * 60_000 };
  localStorage.clear();
  // Everything was already seen: nothing falls nor opens in the picture.
  for (const place of ['barra', 'regalo', 'medallas', 'recreo', ...['jardin', 'circo', 'teatro', 'musica', 'medallas'].map((id) => `coleccion:${id}`), 'fondo:jardin', 'fondo:teatro']) localStorage.setItem(`compaz:visto:${place}`, String(now * 2));
  if (move) {
    let items = poster.homeOf(background);
    for (const [id, x, y, factor, angle] of move) items = poster.reshape(poster.move(poster.detach(items, id), id, x, y), id, factor, angle);
    store.savePoster(background, items, null);
  }
  await chrome.storage.local.set({ compaz: data });
}

const SHOTS = [
  { page: 'screen/screen.html', w: 1135, h: 710, background: 'franjas', state: 'focus' },
  { page: 'popup/popup.html', w: 300, h: 0, background: 'jardin', state: 'idle' },
  { page: 'blocked/blocked.html', w: 760, h: 475, background: 'franjas', state: 'focus' },
  { page: 'screen/screen.html#coleccion', w: 1135, h: 710, background: 'jardin', state: 'idle', settings: { palette: 'negro' } },
  { page: 'screen/screen.html', w: 1135, h: 710, background: 'arcos', state: 'idle', move: [['norte', 60, -70, 1, 0.35]] },
];

/** The picture on its card: wide ones below the words, the popup beside them. */
function card([title, text], image, narrow) {
  return `<!doctype html><meta charset="utf-8"><style>
    * { box-sizing: border-box; margin: 0 } body { width: 1280px; height: 800px; overflow: hidden; background: #ffaea9; color: #18366f; font-family: system-ui, sans-serif; position: relative }
    h1 { font-size: ${narrow ? 56 : 46}px; line-height: 1.1; letter-spacing: -.03em; font-weight: 700 } p { font-size: ${narrow ? 23 : 21}px; margin-top: ${narrow ? 22 : 14}px; line-height: 1.45; font-weight: 500 }
    img { position: absolute; border: 6px solid #fff; border-radius: 18px } .bar { position: absolute; top: -20px; height: 840px; background: #2563d9; transform: skewX(-8deg) }
    ${narrow ? 'header { position: absolute; left: 90px; top: 50%; width: 520px; transform: translateY(-50%) } img { right: 130px; top: 50%; transform: translateY(-50%); height: 690px }' : 'header { padding-top: 46px; text-align: center } img { left: 180px; top: 186px; width: 920px }'}
  </style>${narrow ? '<i class="bar" style="left:905px;width:200px"></i><i class="bar" style="left:1145px;width:60px"></i>' : ''}<header><h1>${title}</h1><p>${text}</p></header><img src="data:image/png;base64,${image}">`;
}

async function capture(lang) {
  const profile = mkdtempSync(join(tmpdir(), 'compaz-capturas-'));
  const chrome = spawn(CHROME, [
    '--headless=new', '--remote-debugging-pipe', '--enable-unsafe-extension-debugging', '--no-first-run', '--no-default-browser-check',
    '--hide-scrollbars', '--mute-audio', `--user-data-dir=${profile}`, `--lang=${lang}`,
    // On macOS the language comes this way; its value is also the only page it opens, a blank one.
    ...(process.platform === 'darwin' ? ['-AppleLanguages', `(${lang})`] : []),
  ], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const pending = new Map();
  let id = 0;
  let rest = '';
  chrome.stdio[4].setEncoding('utf8').on('data', (chunk) => {
    const parts = (rest + chunk).split('\0');
    rest = parts.pop();
    for (const part of parts) {
      const { id: n, result, error, method, params } = JSON.parse(part);
      if (method === 'Runtime.exceptionThrown') console.error(lang, params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
      pending.get(n)?.[error ? 1 : 0](error ? new Error(error.message) : result);
      pending.delete(n);
    }
  });
  chrome.once('exit', (code) => pending.forEach(([, fail]) => fail(new Error(`Chrome se cerró (${code})`))));
  const send = (method, params = {}, sessionId) =>
    new Promise((done, fail) => {
      pending.set(++id, [done, fail]);
      chrome.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
      setTimeout(() => fail(new Error(`${method}: sin respuesta`)), 15_000).unref();
    });
  try {
    const { id: extension } = await send('Extensions.loadUnpacked', { path: PACKAGE });
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const page = (method, params) => send(method, params, sessionId);
    const run = async (expression) => {
      const { result, exceptionDetails } = await page('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    };
    const open = async (url, ms) => {
      await page('Page.navigate', { url });
      await wait(ms);
    };
    const size = (width, height, scale) => page('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
    const shot = async () => (await page('Page.captureScreenshot', { format: 'png' })).data;
    await page('Page.enable');
    await page('Runtime.enable');
    // Only the clock of the screen asks for the date this way: always the same hour in the pictures.
    await page('Page.addScriptToEvaluateOnNewDocument', { source: 'const D = Date; Date = class extends D { constructor(...a) { a.length ? super(...a) : super(2027, 2, 9, 10, 35); } };' });
    const at = (path) => `chrome-extension://${extension}/${path}`;
    const folder = join(OUT, lang);
    mkdirSync(folder, { recursive: true });
    for (const [i, s] of SHOTS.entries()) {
      await size(s.w, s.h || 600, 2);
      await open(at('offscreen/offscreen.html'), 300);
      await run(`(${seed})(${JSON.stringify(s)}, ${JSON.stringify(GARDEN)})`);
      await open('about:blank', 50);
      await open(at(s.page), 2500);
      if (!s.h) await size(s.w, await run('document.body.offsetHeight'), 3);
      await wait(400);
      const image = await shot();
      if (process.env.CRUDAS) writeFileSync(join(folder, `cruda-${i + 1}.png`), Buffer.from(image, 'base64'));
      await size(1280, 800, 1);
      await open('about:blank', 50);
      await run(`document.open(), document.write(${JSON.stringify(card(WORDS[lang][i], image, !s.h))}), document.close(), document.images[0].decode()`);
      await wait(200);
      writeFileSync(join(folder, `captura-${i + 1}.png`), Buffer.from(await shot(), 'base64'));
    }
    console.log(`✓ ${folder}`);
  } finally {
    const closed = new Promise((done) => chrome.once('exit', done));
    chrome.kill();
    await closed;
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

await Promise.all(Object.keys(WORDS).map(capture));

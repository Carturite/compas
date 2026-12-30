// Builds the packages for the stores in paquetes/: one zip for Chrome (and Edge, Brave, Opera) and one for Firefox.
// Same code as dist/, without development tools nor the development key.
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const OUT = 'paquetes';
execFileSync(process.execPath, ['scripts/build.mjs'], { stdio: 'inherit' });

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const fail = (why) => {
  console.error(`✗ ${why}`);
  process.exit(1);
};

mkdirSync(OUT, { recursive: true });
for (const [store, from] of [
  ['chrome', 'dist'],
  ['firefox', 'dist-firefox'],
]) {
  const dir = join(OUT, `compaz-${version}-${store}`);
  rmSync(dir, { recursive: true, force: true });
  cpSync(from, dir, { recursive: true });

  const path = join(dir, 'manifest.json');
  const manifest = JSON.parse(readFileSync(path, 'utf8'));
  delete manifest.key; // The store gives the ID.
  if (manifest.version !== version) fail(`manifest.json dice ${manifest.version} y package.json ${version}`);
  for (const lang of readdirSync(join(dir, '_locales'))) {
    const { extensionName, extensionDescription } = JSON.parse(readFileSync(join(dir, '_locales', lang, 'messages.json'), 'utf8'));
    // The store of Edge finds the languages by these two keys, and skips the ones without them.
    if (!extensionName?.message || !extensionDescription?.message) fail(`Falta el nombre o la descripción en ${lang}`);
    if (extensionDescription.message.length > 132) fail(`La descripción en ${lang} pasa de 132 caracteres`);
  }
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);

  const flag = join(dir, 'platform', 'build.js');
  if (!readFileSync(flag, 'utf8').includes('DEV = true')) fail('No encontré la marca de desarrollo en platform/build.js');
  writeFileSync(flag, 'export const DEV = false;\n');

  const zip = resolve(`${dir}.zip`);
  rmSync(zip, { force: true });
  // Windows brings tar, which also writes zip; macOS and Linux bring zip.
  if (process.platform === 'win32') execFileSync('tar', ['-a', '-cf', zip, '.'], { cwd: dir });
  else execFileSync('zip', ['-qrX', zip, '.'], { cwd: dir });
  console.log(`✓ ${dir}.zip (${(statSync(zip).size / 1e6).toFixed(1)} MB)`);
}

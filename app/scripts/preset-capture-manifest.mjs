import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const ROOT = resolve(APP, '..');
export const PRESET_DIR = resolve(APP, 'public/presets');
export const MANIFEST = resolve(APP, 'preset-captures.json');

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(path) : entry.isFile() ? [path] : [];
  });
}

function sha256(data) { return createHash('sha256').update(data).digest('hex'); }

// Only inputs that can change a preset render belong here. The built browser
// bundle is tracked separately: changing cc-webgl or a dependency changes the
// bundle hash even when no Forma source file changes.
export function sourceHash() {
  const paths = [
    ...walk(resolve(ROOT, 'src')),
    ...['environments', 'textures'].flatMap((name) => walk(resolve(APP, 'public', name))),
    ...['package.json', 'package-lock.json', 'vite.config.ts', 'vite.browser.config.ts'].map((name) => resolve(ROOT, name)),
    resolve(APP, 'vite.config.ts'),
    resolve(APP, 'scripts/capture-preset-thumbs.mjs'),
    resolve(APP, 'scripts/capture-ready.mjs'),
    fileURLToPath(import.meta.url),
  ].sort();
  const hash = createHash('sha256');
  for (const path of paths) {
    hash.update(relative(ROOT, path)).update('\0').update(readFileSync(path)).update('\0');
  }
  return hash.digest('hex');
}

export function bundleHash() {
  const version = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8')).version;
  return sha256(readFileSync(resolve(ROOT, `dist/forma.browser.v${version}.js`)));
}

export function captureManifest(presets) {
  return {
    version: 1,
    sourceHash: sourceHash(),
    bundleHash: bundleHash(),
    captures: presets.map(({ id }) => ({ id, sha256: sha256(readFileSync(resolve(PRESET_DIR, `${id}.png`))) })),
  };
}

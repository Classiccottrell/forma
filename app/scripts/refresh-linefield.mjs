// Keep the offline backgrounds aligned with the drawings a build would fetch.
// Check or refresh the complete set. A bad response must leave all copies alone.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = process.env.VITE_LINEFIELD_DOWNLOADS ?? 'https://classiccottrell.github.io/linefield/downloads/';
const dist = (file) => import(pathToFileURL(resolve(APP, '../dist', file)).href);
const content = await dist('content/index.js');
const { isLinefieldBake, bakeJoinsCurrent } = await dist('runtime/compose.js');
content.registerAllContent();

const wanted = [...new Set(content.composedScenes().map((scene) => scene.piece))];
const { values: { from, check } } = parseArgs({
  options: { check: { type: 'boolean' }, from: { type: 'string' } },
});
const folder = resolve(APP, 'linefield');

async function drawing(name) {
  if (from !== undefined) return readFileSync(resolve(from, name));
  const url = new URL(name, SOURCE);
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} at ${url}`);
  return Buffer.from(await response.arrayBuffer());
}

const copies = new Map();
for (const piece of wanted) {
  const name = `${piece}.html`;
  try {
    const bytes = await drawing(name);
    const html = bytes.toString('utf8');
    if (!isLinefieldBake(html) || !bakeJoinsCurrent(html)) {
      throw new Error('expected a Linefield download with the shared current');
    }
    const title = html.match(/<title>linefield — ([\w-]+)<\/title>/i);
    if (title && title[1] !== piece) throw new Error(`received the drawing for ${title[1]}`);
    if (check && !readFileSync(resolve(folder, name)).equals(bytes)) {
      throw new Error('offline copy differs');
    }
    copies.set(name, bytes);
  } catch (error) {
    console.error(`${name}: ${error.message}`);
    process.exitCode = 1;
  }
}

if (copies.size === wanted.length) {
  for (const [name, bytes] of copies) {
    if (!check) writeFileSync(resolve(folder, name), bytes);
    console.log(`${check ? 'matched' : 'updated'} app/linefield/${name} (${bytes.length} bytes)`);
  }
} else {
  console.error('Left all offline copies unchanged.');
}
const stale = readdirSync(folder).filter((f) => f.endsWith('.html') && !wanted.includes(f.slice(0, -5)));
if (stale.length) console.log(`No scene uses ${stale.join(', ')}`);

import { readFile, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const assetsDir = new URL('../dist/assets/', import.meta.url);

// The site has a lightweight homepage and a separate, lazy editor route. Each chunk
// gets its own budget so growth in one cannot hide in the headroom of the other.
// Budgets sit a few percent above the 3 December 2026 sizes; raise one on purpose, in
// the commit that grows the chunk, never to make a failing check pass.
//   home   = the entry chunk (index-*.js): the whole homepage, and the editor's runtime
//   editor = the lazy App-*.js chunk the editor route loads on top of the entry
// Context snapshots and HTML export load on demand. Both count towards the combined cap.
const chunks = [
  { name: 'home (entry)', match: /^index-.*\.js$/, jsBudget: 157_000, gzipBudget: 51_000 },
  { name: 'editor (lazy App)', match: /^App-.*\.js$/, jsBudget: 820_000, gzipBudget: 217_000 },
  { name: 'context snapshot', match: /^contextSnapshot-.*\.js$/, jsBudget: 2_500, gzipBudget: 1_300 },
  { name: 'scene export', match: /^scenePage-.*\.js$/, jsBudget: 4_000, gzipBudget: 2_000 },
];
const editorRoute = { name: 'editor with snapshot and HTML export', jsBudget: 975_000, gzipBudget: 270_000 };

let files;
try {
  files = (await readdir(assetsDir)).filter((file) => file.endsWith('.js')).sort();
} catch {
  console.error('Bundle check failed: app/dist/assets is missing. Run `npm run build` first.');
  process.exit(1);
}

if (files.length === 0) {
  console.error('Bundle check failed: no JavaScript assets found in app/dist/assets. Run `npm run build` first.');
  process.exit(1);
}

const sizeOf = async (file) => {
  const path = join(assetsDir.pathname, file);
  return { js: await stat(path).then(({ size }) => size), gzip: gzipSync(await readFile(path)).length };
};

const failures = [];
const totals = new Map();
const unclassified = [];
for (const file of files) {
  const group = chunks.find((chunk) => chunk.match.test(file));
  if (!group) {
    unclassified.push(file);
    continue;
  }
  const size = await sizeOf(file);
  const total = totals.get(group.name) ?? { js: 0, gzip: 0 };
  total.js += size.js;
  total.gzip += size.gzip;
  totals.set(group.name, total);
}

if (unclassified.length) {
  failures.push(`no budget for ${unclassified.join(', ')} (add a chunk to check-bundle-size.mjs)`);
}

const report = (budget, total) => {
  console.log(`${budget.name}`);
  console.log(`  JavaScript: ${total.js.toLocaleString()} bytes / ${budget.jsBudget.toLocaleString()} budget`);
  console.log(`  Gzip:       ${total.gzip.toLocaleString()} bytes / ${budget.gzipBudget.toLocaleString()} budget`);
  if (total.js > budget.jsBudget) failures.push(`${budget.name} JavaScript exceeds ${budget.jsBudget.toLocaleString()} bytes`);
  if (total.gzip > budget.gzipBudget) failures.push(`${budget.name} gzip exceeds ${budget.gzipBudget.toLocaleString()} bytes`);
};

const empty = { js: 0, gzip: 0 };
for (const chunk of chunks) report(chunk, totals.get(chunk.name) ?? empty);
const combined = { js: 0, gzip: 0 };
for (const total of totals.values()) {
  combined.js += total.js;
  combined.gzip += total.gzip;
}
report(editorRoute, combined);

if (failures.length) {
  console.error(`Bundle check failed: ${failures.join('; ')}.`);
  process.exit(1);
}

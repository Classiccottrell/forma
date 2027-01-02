// Run after the library build. Work on private copies so a failed check
// cannot update the drawings under test or fetch from the live site.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('../', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'forma-backgrounds-'));
const source = join(dir, 'downloads');
const dest = join(dir, 'app/linefield');
const script = 'scripts/refresh-linefield.mjs';
const pieces = ['flow-field.html', 'grain-field.html', 'funnel.html'];
const snapshot = () => pieces.map((name) => readFileSync(join(dest, name), 'utf8'));
function run(check, expected) {
  const args = [script, '--from', source];
  if (check) args.push('--check');
  const result = spawnSync(process.execPath, args, { cwd: join(dir, 'app'), encoding: 'utf8' });
  if (result.error) throw result.error;
  assert.equal(result.status, expected ? 1 : 0, result.stderr);
  if (expected) assert.match(result.stderr, expected);
}

try {
  mkdirSync(join(dir, 'app/scripts'), { recursive: true });
  copyFileSync(join(app, script), join(dir, 'app', script));
  symlinkSync(join(app, '../dist'), join(dir, 'dist'), 'junction');
  cpSync(join(app, 'linefield'), dest, { recursive: true });
  cpSync(dest, source, { recursive: true });
  const original = snapshot();
  run(true);
  const changed = original[0] + '\n<!-- reviewed frame -->\n';
  writeFileSync(join(source, pieces[0]), changed);
  run(true, /flow-field.html: offline copy differs/);
  assert.deepEqual(snapshot(), original);

  // The first file has changed. If any other download fails, keep all three.
  const last = join(source, pieces[2]);
  writeFileSync(last, original[1]);
  run(false, /received the drawing for grain-field/);
  assert.deepEqual(snapshot(), original);
  writeFileSync(last, original[2].replaceAll('__pageCurrent__', 'oldDrawing'));
  run(false, /shared current/);
  assert.deepEqual(snapshot(), original);
  rmSync(last);
  run(false, /funnel.html: ENOENT/);
  assert.deepEqual(snapshot(), original);

  writeFileSync(last, original[2]);
  run(false);
  run(true);
  assert.deepEqual(snapshot(), [changed, ...original.slice(1)]);
  console.log('Checked identical, changed, swapped, legacy and missing drawings, then refreshed and compared all three.');
} finally {
  rmSync(dir, { recursive: true, force: true });
}

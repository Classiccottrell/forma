import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

// These are the published review's original scene payloads. Only the
// editor address changes. Never rewrite them from the new presets.
const record = new URL('../reviews/2026-12-09-materials/README.md', import.meta.url);
const archive = [...(await readFile(record, 'utf8')).matchAll(/\[([a-z-]+) scene\]\([^\s]*?(#scene=[\w-]+)\)/g)];
assert.equal(archive.length, 8);
const editor = (process.env.FORMA_DEV_ORIGIN ?? 'http://127.0.0.1:5194').replace(/\/$/, '') + '/editor';
const out = process.env.FORMA_SAVED_FRAMES;
if (out) await mkdir(out, { recursive: true });
const decode = hash => JSON.parse(Buffer.from(hash.slice(7), 'base64url').toString());
const browser = await chromium.launch({
  headless: true, channel: 'chrome',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

const errors = [];
async function open(hash) {
  const page = await browser.newPage({ viewport: { width: 900, height: 640 }, reducedMotion: 'reduce' });
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(60_000);
  const device = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
  });
  assert.match(device, /swiftshader/i);
  const lighting = decode(hash).c.environmentId === 'softbox' && page.waitForResponse('**/studio-small-01.hdr');
  await page.goto(editor + hash);
  await page.locator('.viewport-host canvas').waitFor();
  if (lighting) {
    const file = await lighting;
    assert(file.ok());
    await file.finished();
  }
  return page;
}

async function copyScene(page) {
  const copy = page.getByTestId('copy-link-btn');
  if (!await copy.isVisible()) await page.getByTestId('section-header-export').click();
  await copy.click();
  return new URL(await page.getByTestId('embed-output').inputValue()).hash;
}

// A transparent outline and a distinct file can still enclose a flat white
// cutout. Check the face of the archived glass at the same size on two pages.
// The rectangle stays inside the object, away from the edge and floor.
async function checkGlass(page, png) {
  const result = await page.evaluate(async bytes => {
    const blob = new Blob([Uint8Array.from(atob(bytes), c => c.charCodeAt(0))], { type: 'image/png' });
    const image = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(image, 0, 0);
    const clear = ctx.getImageData(0, 0, 1, 1).data[3];
    const face = () => ctx.getImageData(200, 120, 80, 60).data;
    const pixels = face();
    let translucent = 0;
    for (let i = 3; i < pixels.length; i += 4) {
      if (pixels[i] > 16 && pixels[i] < 240) translucent++;
    }
    const ranges = ['#121920', '#f1f2f5'].map(color => {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0);
      const rgb = face(), values = [];
      for (let i = 0; i < rgb.length; i += 4) {
        values.push(Math.round(0.2126 * rgb[i] + 0.7152 * rgb[i + 1] + 0.0722 * rgb[i + 2]));
      }
      values.sort((a, b) => a - b);
      return values[Math.floor(0.98 * values.length)] - values[Math.floor(0.02 * values.length)];
    });
    image.close();
    return { clear, translucent, ranges };
  }, png.toString('base64'));
  assert.equal(result.clear, 0, 'Glass PNG background is opaque');
  assert(result.translucent > 2400, 'The centre of the glass lost transmission');
  assert(result.ranges.every(n => n > 30), 'Glass PNG lost its reflections on a dark or light page');
  console.log('Glass transparency and reflected light', result);
}

async function compare(page, hash) {
  const expected = decode(hash), actual = decode(await copyScene(page));
  assert.equal(new URL(page.url()).hash, '');
  assert.deepEqual(actual.c, expected.c);
  assert.equal(actual.v.spin, expected.v.spin, 'A stationary scene inherited spin');
  for (const key of Object.keys(expected.v)) assert.deepEqual(actual.v[key], expected.v[key], key);
  assert.deepEqual(errors, []);
}

try {
  const chrome = archive.find(([, id]) => id === 'studio-chrome')[2];
  const pool = archive.find(([, id]) => id === 'water-no-shadow')[2];

  if (!process.argv.includes('--links-only')) {
    const frames = [];
    for (const [, id, hash] of archive) {
      const page = await open(hash);
      await compare(page, hash);
      await page.getByTestId('export-width').fill('480');
      await page.getByTestId('export-height').fill('300');
      await page.getByRole('radio', { name: '1×' }).click();
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-png-btn').click()]);
      const png = await readFile(await download.path());
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [480, 300]);
      if (id === 'studio-glass') await checkGlass(page, png);
      if (out) await writeFile(resolve(out, id + '.png'), png);
      frames.push(png.toString('base64'));
      await page.close();
      console.log(id, 'reopened and exported');
    }
    assert.equal(new Set(frames).size, 8, 'Two distinct studies produced identical PNGs');
  }

  const original = await open(chrome);
  await original.emulateMedia({ reducedMotion: 'no-preference' });
  await original.getByRole('button', { name: 'Pause motion' }).click();
  await original.getByTestId('auto-spin-toggle').click();
  await original.getByLabel('Auto-spin speed').fill('3.5');
  const rotating = await copyScene(original);
  assert.equal(decode(rotating).v.spin, -21);
  await original.close();

  const page = await open(rotating);
  const autoSpin = page.getByTestId('auto-spin-toggle');
  const speed = page.getByLabel('Auto-spin speed');
  await compare(page, rotating);
  assert(await autoSpin.isDisabled());
  assert.equal(await speed.inputValue(), '3.5');
  await page.reload();
  await page.locator('.viewport-host canvas').waitFor();
  await compare(page, rotating);
  await page.goto(editor + pool);
  await page.waitForFunction(() => !location.hash);
  await compare(page, pool);
  await page.getByRole('button', { name: 'Undo last change' }).click();
  await compare(page, rotating);
  await page.getByRole('button', { name: 'Redo last change' }).click();
  await compare(page, pool);
  await page.goBack();
  await compare(page, rotating);
  await page.goForward();
  await compare(page, pool);
  await page.goBack();
  await compare(page, rotating);

  // Check the actual camera too. A matching URL alone could pass even if
  // OrbitControls kept turning a reduced-motion scene or turned backwards.
  const readView = async () => decode(await copyScene(page)).v;
  async function turn() {
    const from = (await readView()).azimuth;
    await page.evaluate(async () => {
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
    });
    const to = (await readView()).azimuth;
    return ((to - from + 540) % 360) - 180;
  }
  assert.equal(await turn(), 0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByRole('button', { name: 'Pause motion' }).waitFor();
  assert(await turn() < 0, 'Auto-spin did not turn the camera to the left');
  await page.getByTestId('pause-motion').click();
  assert.equal(await turn(), 0);
  await speed.fill('-3.5');
  assert.equal((await readView()).spin, 21);
  await page.getByRole('button', { name: 'Resume motion' }).click();
  assert(await turn() > 0, 'Negative speed did not reverse the camera');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'Still preview' }).waitFor();
  assert.equal(await turn(), 0);
  assert.deepEqual(errors, []);
  await page.close();
  console.log('Both directions, pause and reduced motion passed.');
  console.log('Spin, same-tab links, reload, undo, redo, Back and Forward passed.');
} finally {
  await browser.close();
}

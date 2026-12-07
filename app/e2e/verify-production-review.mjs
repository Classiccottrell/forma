import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const origin = process.env.FORMA_DEV_ORIGIN ?? 'http://localhost:5188';
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const errors = [];
try {
  const page = await browser.newPage({
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
    viewport: { width: 800, height: 600 },
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(`${origin}/editor`);
  await page.waitForSelector('.viewport-host canvas');

  await page.getByTestId('section-header-presets').click();
  const form = page.locator('#section-body-matter [role="radiogroup"][aria-label="Form"]');
  const checked = () => form.locator('[aria-checked="true"]').innerText();
  await page.getByTestId('preset-liquid-copper-softbox').click();
  assert.equal(await checked(), 'Liquid');
  await page.getByTestId('preset-chrome-blob-gradient-sky').click();
  assert.equal(await checked(), 'Off');
  await page.getByRole('button', { name: 'Undo last change' }).click();
  assert.equal(await checked(), 'Liquid');
  await page.getByRole('button', { name: 'Redo last change' }).click();
  assert.equal(await checked(), 'Off');
  console.log('Preset, undo and redo restore the complete scene.');

  await page.getByTestId('section-header-export').click();
  await page.getByTestId('export-width').fill('320');
  await page.getByTestId('export-height').fill('192');
  const canvasSize = () => page.locator('.viewport-host canvas').evaluate((canvas) => [canvas.width, canvas.height]);
  const liveSize = await canvasSize();
  for (const scale of [1, 2, 4]) {
    await page.getByRole('radio', { name: `${scale}×` }).click();
    const [result] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('export-png-btn').click(),
    ]);
    const bytes = await readFile(await result.path());
    assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [320 * scale, 192 * scale]);
    assert.deepEqual(await canvasSize(), liveSize);
  }
  console.log('1×, 2× and 4× PNGs have exact requested dimensions on a 2× display.');

  await page.locator('.viewport-host canvas').evaluate((canvas) => {
    canvas.toBlob = (callback) => setTimeout(() => callback(null), 25);
  });
  await page.getByTestId('export-png-btn').click();
  await page.getByRole('alert').filter({ hasText: 'Export failed' }).waitFor();
  assert.deepEqual(await canvasSize(), liveSize);
  console.log('The canvas is restored after a PNG encoding failure.');

  for (let attempt = 0; attempt < 2; attempt++) {
    await page.locator('.viewport-host canvas').evaluate((canvas) => {
      const extension = canvas.getContext('webgl2').getExtension('WEBGL_lose_context');
      window.restoreFormaContext = () => extension.restoreContext();
      extension.loseContext();
    });
    await page.getByText('Renderer recovering…').waitFor();
    await page.evaluate(() => window.restoreFormaContext());
    await page.getByText('Renderer recovering…').waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.querySelector('.viewport-host canvas')?.width > 500);
    assert.equal(await page.locator('.viewport-host canvas').count(), 1);
    assert.equal(await checked(), 'Off');
  }
  await page.close();
  console.log('The editor remounted a single canvas after each of two WebGL context losses.');

  const fallback = await browser.newPage({ reducedMotion: 'reduce' });
  fallback.on('pageerror', (error) => errors.push(String(error)));
  await fallback.addInitScript(() => {
    window.blockFormaWebGL = true;
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (type.startsWith('webgl') && window.blockFormaWebGL) return null;
      return original.call(this, type, ...args);
    };
  });
  await fallback.goto(`${origin}/editor`);
  await fallback.getByText(/Forma needs WebGL 2/).waitFor();
  await fallback.evaluate(() => { window.blockFormaWebGL = false; });
  await fallback.getByRole('button', { name: 'Retry preview' }).click();
  await fallback.waitForSelector('.viewport-host canvas');
  await fallback.getByText(/Forma needs WebGL 2/).waitFor({ state: 'hidden' });
  await fallback.close();
  console.log('WebGL unavailable shows a recovery message and Retry preview works.');
  assert.deepEqual(errors, []);
} catch (error) {
  if (errors.length) console.error(errors.join('\n'));
  throw error;
} finally {
  await browser.close();
}

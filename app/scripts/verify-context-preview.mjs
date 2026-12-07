// With the app dev server running, exercise context modes in a real browser.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const app = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const origin = process.env.FORMA_DEV_ORIGIN ?? 'http://localhost:5188';
const out = resolve(app, 'reviews/2026-12-05-context');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [
  '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
] });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(`${origin}/editor`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('canvas', { state: 'attached', timeout: 45_000 });
  await page.getByTestId('panel-toggle').click();
  const captures = [];
  for (const mode of ['object', 'landing', 'card', 'mobile']) {
    await page.getByLabel('View as').selectOption(mode);
    await page.waitForFunction((mode) => {
      const frame = document.querySelector('[data-testid="preview-frame"]');
      const canvas = frame?.querySelector('canvas');
      if (!frame || !canvas) return false;
      const bounds = frame.getBoundingClientRect();
      const expected = { object: 1440, landing: 1392, card: 480, mobile: 350 }[mode];
      return Math.abs(bounds.width - expected) <= 2
        && Math.abs(canvas.width - Math.round(bounds.width - (mode === 'object' ? 0 : 2))) <= 2
        && Math.abs(canvas.height - Math.round(bounds.height - (mode === 'object' ? 0 : 2))) <= 2;
    }, mode, { timeout: 20_000 });
    await page.waitForTimeout(1000);
    const measure = await page.evaluate(() => {
      const frame = document.querySelector('[data-testid="preview-frame"]');
      const canvas = frame?.querySelector('canvas');
      const bounds = frame?.getBoundingClientRect();
      return { mode: frame?.getAttribute('data-preview-mode'), width: bounds?.width, height: bounds?.height, canvasWidth: canvas?.width, canvasHeight: canvas?.height };
    });
    if (measure.mode !== mode || !measure.canvasWidth || !measure.canvasHeight) throw new Error(`${mode}: frame/canvas missing: ${JSON.stringify(measure)}`);
    captures.push({ mode, measure, src: `data:image/png;base64,${(await page.screenshot()).toString('base64')}` });
    console.log(`${mode}: ${JSON.stringify(measure)}`);
  }
  await page.locator('.context-copy-editor summary').click();
  await page.getByLabel('Headline').fill('The space between things');
  if (await page.locator('.preview-foreground h2').textContent() !== 'The space between things') throw new Error('foreground copy did not update');
  await page.getByLabel('Text color').selectOption('dark');
  if (!await page.locator('.preview-foreground-dark').count()) throw new Error('foreground tone did not update');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByTestId('auto-spin-toggle').click();
  await page.waitForTimeout(600);
  await page.getByTestId('pause-motion').click();
  const cameraPosition = () => page.evaluate(() => {
    const camera = window.__formaDebug?.camera;
    return camera ? [camera.position.x, camera.position.y, camera.position.z] : null;
  });
  const pausedAt = await cameraPosition();
  await page.waitForTimeout(700);
  const pausedAfter = await cameraPosition();
  if (!pausedAt || JSON.stringify(pausedAt) !== JSON.stringify(pausedAfter)) throw new Error('pause did not freeze camera motion');
  await page.getByTestId('replay-motion').click();
  await page.waitForTimeout(700);
  const replayed = await cameraPosition();
  if (!replayed || JSON.stringify(replayed) === JSON.stringify(pausedAfter)) throw new Error('replay did not restart motion');
  await page.locator('.context-copy-editor summary').click();
  const [snapshot] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save preview' }).click(),
  ]);
  const snapshotPath = resolve(out, 'snapshot-mobile.png');
  if (snapshot.suggestedFilename() !== 'forma-mobile-preview.png') throw new Error('snapshot filename does not identify the context');
  await snapshot.saveAs(snapshotPath);
  const bytes = await import('node:fs/promises').then(({ readFile }) => readFile(snapshotPath));
  if (bytes.readUInt32BE(16) !== 348 || bytes.readUInt32BE(20) !== 648) throw new Error('snapshot dimensions do not match the mobile canvas');
  const snapshotCoverage = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = data;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const copy = ctx.getImageData(24, 420, 230, 180).data;
    let darkPixels = 0;
    for (let i = 0; i < copy.length; i += 4) {
      if (copy[i] < 40 && copy[i + 1] < 40 && copy[i + 2] < 40 && copy[i + 3] === 255) darkPixels++;
    }
    return darkPixels;
  }, `data:image/png;base64,${bytes.toString('base64')}`);
  if (snapshotCoverage < 300) throw new Error('snapshot did not include the dark foreground copy');
  await page.getByTestId('pause-motion').click();
  await page.getByTestId('reset-composition').click();
  await page.getByTestId('pause-motion').getByText('Pause motion').waitFor();
  await page.close();
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  phone.on('pageerror', (error) => errors.push(String(error)));
  await phone.goto(`${origin}/editor`, { waitUntil: 'domcontentloaded' });
  try {
    await phone.waitForSelector('canvas', { state: 'attached', timeout: 45_000 });
  } catch (error) {
    writeFileSync(resolve(out, 'phone-failure.png'), await phone.screenshot());
    throw new Error(`phone canvas unavailable: ${errors.join('; ') || String(error)}`);
  }
  await phone.getByLabel('View as').selectOption('mobile');
  await phone.waitForFunction(() => {
    const frame = document.querySelector('[data-testid="preview-frame"]');
    const bounds = frame?.getBoundingClientRect();
    const canvas = frame?.querySelector('canvas');
    return bounds && canvas && bounds.width <= 366 && bounds.height <= 622 && bounds.left >= 0 && bounds.right <= innerWidth
      && Math.abs(canvas.width - Math.round(bounds.width - 2)) <= 2
      && Math.abs(canvas.height - Math.round(bounds.height - 2)) <= 2;
  }, null, { timeout: 20_000 });
  await phone.waitForTimeout(1500);
  const phoneLayout = await phone.evaluate(() => {
    const frameBottom = document.querySelector('[data-testid="preview-frame"]').getBoundingClientRect().bottom;
    return [...document.querySelectorAll('.toolbelt button')].map((button) => ({
      text: button.textContent.trim(), top: button.getBoundingClientRect().top, bottom: button.getBoundingClientRect().bottom, frameBottom,
    }));
  });
  if (phoneLayout.some(({ top, bottom, frameBottom }) => top < frameBottom || bottom > 844)) throw new Error(`phone transport overlaps preview or viewport: ${JSON.stringify(phoneLayout)}`);
  const phoneScreenshot = await phone.screenshot();
  const stillBackdrop = await phone.evaluate(async (src) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    const sample = document.createElement('canvas');
    sample.width = sample.height = 1;
    const ctx = sample.getContext('2d');
    ctx.drawImage(image, 190, 140, 1, 1, 0, 0, 1, 1);
    return Array.from(ctx.getImageData(0, 0, 1, 1).data);
  }, `data:image/png;base64,${phoneScreenshot.toString('base64')}`);
  if (stillBackdrop[2] < 170) throw new Error(`default WebGL backdrop is missing in the phone still: ${stillBackdrop}`);
  writeFileSync(resolve(out, 'phone.png'), phoneScreenshot);
  await phone.close();
  const still = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  still.on('pageerror', (error) => errors.push(String(error)));
  await still.goto(`${origin}/editor`, { waitUntil: 'domcontentloaded' });
  await still.waitForSelector('canvas', { timeout: 30_000 });
  await still.getByLabel('View as').selectOption('mobile');
  await still.getByTestId('pause-motion').getByText('Still preview').waitFor();
  if (await still.getByTestId('replay-motion').isEnabled()) throw new Error('replay enabled under reduced motion');
  await still.getByTestId('reset-composition').click();
  if (await still.getByTestId('pause-motion').isEnabled()) throw new Error('edit resumed reduced-motion preview');
  await still.waitForTimeout(1100);
  writeFileSync(resolve(out, 'reduced-motion.png'), await still.screenshot());
  await still.close();
  if (errors.length) throw new Error(errors.join('\n'));

  const sheet = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  await sheet.setContent(`<style>body{margin:0;background:#0b0c10;color:#eee;font:13px system-ui}header{padding:14px}main{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;padding:10px}figure{margin:0;border:1px solid #444}img{display:block;width:100%}figcaption{padding:6px}</style><header>Forma context preview · same live scene · 1440×900 browser viewport</header><main>${captures.map(({ mode, src }) => `<figure><img src="${src}"><figcaption>${mode}</figcaption></figure>`).join('')}</main>`);
  await sheet.evaluate(() => Promise.all([...document.images].map((img) => img.decode())));
  writeFileSync(resolve(out, 'contact-sheet.png'), await sheet.screenshot({ fullPage: true }));
  writeFileSync(resolve(out, 'manifest.json'), JSON.stringify(captures.map(({ mode, measure }) => ({ mode, ...measure })), null, 2) + '\n');
  await sheet.close();
} finally {
  await browser.close();
}

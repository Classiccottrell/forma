// Run after npm run build, with the app dev server running. Captures the
// authored Gas progression at a fixed camera for shape readability review.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const app = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const origin = process.env.FORMA_DEV_ORIGIN ?? 'http://localhost:5185';
const out = resolve(app, 'reviews/2026-12-05-gas');
mkdirSync(out, { recursive: true });
const dist = (file) => import(pathToFileURL(resolve(app, '../dist', file)).href);
const content = await dist('content/index.js');
const { composition } = await dist('content/presets.js');
const { generateEmbedCode } = await dist('runtime/embed.js');
content.registerAllContent();

const cases = ['soft-blob', 'torus', 'spring'].flatMap((shape) =>
  [0.25, 0.55, 0.85, 1].map((disperse) => ({ shape, disperse })));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [
  '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
] });
try {
  const page = await browser.newPage({ viewport: { width: 480, height: 480 }, deviceScaleFactor: 1 });
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  const captures = [];
  for (const { shape, disperse } of cases) {
    errors.length = 0;
    const scene = composition({ shapeId: shape, materialId: 'chrome', environmentId: 'gradient-sky', matter: {
      form: 'gas', motion: 'manual', cursor: 'off', disperse,
    } });
    const snippet = generateEmbedCode(scene, { libraryUrl: `${origin}/embed/forma.js`, assetBase: `${origin}/`, height: '100vh', view: { fill: 0.56, azimuth: 24, elevation: 8 } });
    await page.setContent(`<!doctype html><body style="margin:0;background:#11131a">${snippet}</body>`, { waitUntil: 'load' });
    await page.waitForSelector('[data-forma-ready]', { state: 'attached', timeout: 30_000 });
    await page.waitForTimeout(400);
    if (errors.length) throw new Error(`${shape}/${disperse}: ${errors.join('; ')}`);
    const shot = await page.screenshot();
    captures.push({ shape, disperse, src: `data:image/png;base64,${shot.toString('base64')}` });
    console.log(`${captures.length}/${cases.length} ${shape} ${disperse}`);
  }
  const sheet = await browser.newPage({ viewport: { width: 1260, height: 900 }, deviceScaleFactor: 1 });
  await sheet.setContent(`<style>
    *{box-sizing:border-box}body{margin:0;background:#0b0c10;color:#e7e7ed;font:12px system-ui}
    header{padding:16px}h1{font-size:16px;margin:0 0 4px}
    main{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;padding:0 16px 20px}
    figure{margin:0;border:1px solid #333}img{display:block;width:100%;aspect-ratio:1}
    figcaption{padding:5px 7px}
  </style><header><h1>Gas shape readability</h1></header><main>${captures.map(({ shape, disperse, src }) => `<figure><img src="${src}" alt=""><figcaption>${shape} · Disperse ${disperse}</figcaption></figure>`).join('')}</main>`);
  await sheet.evaluate(() => Promise.all([...document.images].map((img) => img.decode())));
  writeFileSync(resolve(out, 'contact-sheet.png'), await sheet.screenshot({ fullPage: true }));
  writeFileSync(resolve(out, 'manifest.json'), JSON.stringify(captures.map(({ shape, disperse }) => ({ shape, disperse })), null, 2) + '\n');
  await sheet.close();
  console.log(`sheet: ${resolve(out, 'contact-sheet.png')}`);
} finally {
  await browser.close();
}

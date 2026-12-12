// Capture every registered shape in one neutral scene for art-direction review.
// Start the app dev server first, then run: node scripts/capture-shape-audit.mjs [--matrix]
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const app = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const origin = process.env.FORMA_DEV_ORIGIN ?? 'http://localhost:5184';
const matrix = process.argv.includes('--matrix');
const out = resolve(app, matrix ? 'reviews/2026-12-05-matrix' : 'reviews/2026-12-05-shapes');
mkdirSync(out, { recursive: true });
const dist = (file) => import(pathToFileURL(resolve(app, '../dist', file)).href);
const content = await dist('content/index.js');
const { shapeRegistry } = await dist('registry/instances.js');
const { composition } = await dist('content/presets.js');
const { generateEmbedCode } = await dist('runtime/embed.js');
content.registerAllContent();
const shapes = shapeRegistry.list();
const sampleIds = ['soft-blob', 'knot', 'vase', 'card', 'torus', 'gem', 'spring'];
const looks = [
  { name: 'ceramic · studio · solid', material: 'ceramic', environment: 'studio', form: 'solid' },
  { name: 'chrome · studio · solid', material: 'chrome', environment: 'studio', form: 'solid' },
  { name: 'glass · softbox · solid', material: 'frosted-glass', environment: 'softbox', form: 'solid' },
  { name: 'chrome · sky · solid', material: 'chrome', environment: 'gradient-sky', form: 'solid' },
  { name: 'chrome · studio · liquid', material: 'chrome', environment: 'studio', form: 'liquid' },
  { name: 'chrome · sky · gas', material: 'chrome', environment: 'gradient-sky', form: 'gas' },
];
const cases = matrix
  ? sampleIds.flatMap((id) => looks.map((look) => ({ shape: shapeRegistry.require(id), look })))
  : shapes.map((shape) => ({ shape, look: looks[0] }));

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [
  '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
] });
try {
  const probe = await browser.newPage();
  const gl = await probe.evaluate(() => {
    const c = document.createElement('canvas').getContext('webgl');
    const ext = c?.getExtension('WEBGL_debug_renderer_info');
    return ext ? c.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
  });
  await probe.close();
  if (!/swiftshader/i.test(gl)) throw new Error(`expected SwiftShader, got ${gl}`);

  const captures = [];
  const page = await browser.newPage({ viewport: { width: 480, height: 480 }, deviceScaleFactor: 1 });
  // Give setContent the app's loopback origin; about:blank cannot load the
  // localhost bundle under Chromium's private-network policy.
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  for (const { shape, look } of cases) {
    errors.length = 0;
    const scene = composition({ shapeId: shape.id, materialId: look.material, environmentId: look.environment, matter: {
      form: look.form, motion: 'manual', cursor: 'off', disperse: look.form === 'gas' ? 0.55 : look.form === 'liquid' ? 0.3 : 0,
    } });
    const snippet = generateEmbedCode(scene, { libraryUrl: `${origin}/embed/forma.js`, assetBase: `${origin}/`, height: '100vh', view: { fill: 0.56, azimuth: 24, elevation: 8 } });
    await page.setContent(`<!doctype html><html><body style="margin:0;background:#11131a">${snippet}</body></html>`, { waitUntil: 'load' });
    try {
      await page.waitForSelector('[data-forma-ready]', { state: 'attached', timeout: 30_000 });
    } catch (error) {
      writeFileSync(resolve(out, 'failed-shape.png'), await page.screenshot());
      throw new Error(`${shape.id}/${look.name}: never became ready; ${errors.join('; ') || String(error)}`);
    }
    await page.waitForTimeout(400);
    if (errors.length) throw new Error(`${shape.id}/${look.name}: ${errors.join('; ')}`);
    const shot = await page.screenshot();
    captures.push({ id: shape.id, label: matrix ? look.name : shape.label, src: `data:image/png;base64,${shot.toString('base64')}` });
    console.log(`${captures.length}/${cases.length} ${shape.id} ${matrix ? look.name : ''}`);
  }
  await page.close();

  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
  })[char]);
  const sheet = await browser.newPage({ viewport: { width: matrix ? 1512 : 1260, height: 900 }, deviceScaleFactor: 1 });
  await sheet.setContent(`<style>
    *{box-sizing:border-box}body{margin:0;background:#0b0c10;color:#e7e7ed;font:12px system-ui}
    header{padding:16px}h1{font-size:16px;margin:0 0 4px}p{margin:0;color:#aaa}
    main{display:grid;grid-template-columns:repeat(${matrix ? 6 : 5},1fr);gap:8px;padding:0 16px 20px}
    figure{margin:0;border:1px solid #333}img{display:block;width:100%;aspect-ratio:1}
    figcaption{padding:5px 7px}small{display:block;color:#92929d;font-family:monospace}
  </style><header><h1>Forma ${matrix ? 'material and matter matrix' : 'neutral shape audit'}</h1><p>${captures.length} captures · ${matrix ? '7 shapes × 6 authored looks' : 'ceramic / studio / solid'} · fixed camera · SwiftShader</p></header><main>${captures.map(({ id, label, src }) => `<figure><img src="${src}" alt=""><figcaption>${escapeHtml(label)}<small>${escapeHtml(id)}</small></figcaption></figure>`).join('')}</main>`);
  await sheet.evaluate(() => Promise.all([...document.images].map((img) => img.decode())));
  writeFileSync(resolve(out, 'contact-sheet.png'), await sheet.screenshot({ fullPage: true }));
  const manifest = matrix
    ? { renderer: gl, cases: captures.map(({ id, label }) => ({ id, label })) }
    : { renderer: gl, shapeIds: captures.map(({ id }) => id) };
  writeFileSync(resolve(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  await sheet.close();
  console.log(`sheet: ${resolve(out, 'contact-sheet.png')}`);
} finally {
  await browser.close();
}

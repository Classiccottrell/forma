// Capture every registered shape in one neutral scene for art-direction review.
// Serve the built app, then run node scripts/capture-shape-audit.mjs [--matrix | --finishes].
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { currentPlayer, withPlayer, holdFrame } from './capture-ready.mjs';
import { bundleHash } from './preset-capture-manifest.mjs';

const app = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const origin = (process.env.FORMA_DEV_ORIGIN ?? 'http://localhost:5184').replace(/\/$/, '');
const matrix = process.argv.includes('--matrix');
const finishes = process.argv.includes('--finishes');
assert(!(finishes && matrix), 'Choose one sheet at a time.');
// Keep the original audit available for comparison.
const out = process.env.FORMA_AUDIT_OUT ?? mkdtempSync(resolve(tmpdir(), 'forma-audit-'));
mkdirSync(out, { recursive: true });
const dist = (file) => import(pathToFileURL(resolve(app, '../dist', file)).href);
const content = await dist('content/index.js');
const { shapeRegistry, environmentRegistry } = await dist('registry/instances.js');
const { composition } = await dist('content/presets.js');
const { generateEmbedCode, generateStandaloneHtml } = await dist('runtime/embed.js');
content.registerAllContent();
const shapes = shapeRegistry.list();
const sampleIds = ['soft-blob', 'knot', 'vase', 'card', 'torus', 'gem', 'spring'];
const looks = [
  { name: 'ceramic · studio · solid', material: 'ceramic', environment: 'studio', form: 'solid' },
  { name: 'chrome · studio · solid', material: 'chrome', environment: 'studio', form: 'solid' },
  { name: 'frosted · softbox · solid', material: 'frosted-glass', environment: 'softbox', form: 'solid' },
  { name: 'chrome · sky · solid', material: 'chrome', environment: 'gradient-sky', form: 'solid' },
  { name: 'chrome · studio · liquid', material: 'chrome', environment: 'studio', form: 'liquid' },
  { name: 'chrome · sky · gas', material: 'chrome', environment: 'gradient-sky', form: 'gas' },
];
// Keep the older audit's 480 px camera. The additional study compares
// two transmissions in the same light and two opaque surfaces.
const finishesToCheck = [
  { name: 'Glass · Softbox', material: 'glass', environment: 'softbox' },
  { name: 'Frosted · Softbox', material: 'frosted-glass', environment: 'softbox' },
  { name: 'Ceramic · Studio', material: 'ceramic', environment: 'studio' },
  { name: 'Metal · Midnight', material: 'metal', environment: 'midnight', color: '#38445a' },
];
const compare = (ids, looks) => ids.flatMap(id => looks.map(look => ({ shape: shapeRegistry.require(id), look })));
const cases = finishes
  ? compare(['soft-blob', 'notched-card', 'knot', 'torus', 'spring'], finishesToCheck)
  : matrix ? compare(sampleIds, looks)
    : shapes.map(shape => ({ shape, look: looks[0] }));
const columns = finishes ? 4 : matrix ? 6 : 5;
const title = finishes ? 'surface finishes' : matrix ? 'material and matter matrix' : 'neutral shape audit';
const summary = finishes ? 'hosted and offline frames matched' : matrix ? '7 shapes × 6 authored looks' : 'ceramic / studio / solid';
const view = { fill: 0.56, azimuth: 24, elevation: 8 };
const hash = bundleHash();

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

  const libraryUrl = origin + '/embed/forma.js';
  const library = await currentPlayer(libraryUrl);

  async function capture(html, hdrPath, offline) {
    const page = await browser.newPage({
      viewport: { width: 480, height: 480 }, deviceScaleFactor: 1, reducedMotion: 'reduce',
    });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => {
      if (m.type() === 'error' || /Shader Error|GL_INVALID/.test(m.text())) errors.push(m.text());
    });
    const markup = withPlayer(html);
    const url = origin + '/audit.html';
    try {
      if (offline) {
        await page.context().setOffline(true);
        page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()); });
        const path = resolve(out, 'standalone.html');
        writeFileSync(path, markup);
        await page.goto(pathToFileURL(path).href);
      } else {
        await page.route(url, r => r.fulfill({ contentType: 'text/html', body: markup }));
        await page.goto(url);
      }
      await holdFrame(page, hdrPath);
      const shot = await page.screenshot({ timeout: 90_000 });
      assert.deepEqual(errors, []);
      return shot;
    } catch (error) {
      writeFileSync(resolve(out, 'failed-shape.png'), await page.screenshot());
      throw new Error(errors.join(' · ') || String(error), { cause: error });
    } finally {
      await page.close();
    }
  }

  const captures = [];
  for (const { shape, look } of cases) {
    const form = look.form ?? 'solid';
    const scene = composition({
      shapeId: shape.id, materialId: look.material, environmentId: look.environment,
      materialOverrides: look.color && { color: look.color },
      matter: { form, motion: 'manual', cursor: 'off', disperse: form === 'gas' ? 0.55 : form === 'liquid' ? 0.3 : 0 },
    });
    const { hdrPath } = environmentRegistry.require(look.environment);
    const snippet = generateEmbedCode(scene, { libraryUrl, assetBase: origin + '/', height: '100vh', view });
    const shot = await capture(`<!doctype html><html><body style="margin:0;background:#11131a">${snippet}</body></html>`, hdrPath, false);
    writeFileSync(resolve(out, `${shape.id}-${look.material}-${look.environment}-${form}.png`), shot);
    if (finishes) {
      const inlineAssets = {};
      if (hdrPath) {
        const path = 'environments/' + hdrPath;
        inlineAssets[path] = 'data:application/octet-stream;base64,' + readFileSync(resolve(app, 'public', path)).toString('base64');
      }
      const html = generateStandaloneHtml(scene, { inlineAssets, inlineLibrary: library.toString(), view, background: '#11131a' });
      const saved = await capture(html, hdrPath, true);
      assert(shot.equals(saved), `${shape.id} / ${look.name} changed offline`);
    }
    const label = matrix || finishes ? look.name : shape.label;
    captures.push({ id: shape.id, label, src: `data:image/png;base64,${shot.toString('base64')}` });
    console.log(`${captures.length}/${cases.length} ${shape.id} ${label}`);
  }

  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
  })[char]);
  const sheet = await browser.newPage({ viewport: { width: 252 * columns, height: 900 }, deviceScaleFactor: 1 });
  await sheet.setContent(`<style>
    *{box-sizing:border-box}body{margin:0;background:#0b0c10;color:#e7e7ed;font:12px system-ui}
    header{padding:16px}h1{font-size:16px;margin:0 0 4px}p{margin:0;color:#aaa}
    main{display:grid;grid-template-columns:repeat(${columns},1fr);gap:8px;padding:0 16px 20px}
    figure{margin:0;border:1px solid #333}img{display:block;width:100%;aspect-ratio:1}
    figcaption{padding:5px 7px}small{display:block;color:#92929d;font-family:monospace}
  </style><header><h1>Forma ${title}</h1><p>${captures.length} captures · ${summary} · fixed camera · SwiftShader</p></header><main>${captures.map(({ id, label, src }) => `<figure><img src="${src}" alt=""><figcaption>${escapeHtml(label)}<small>${escapeHtml(id)}</small></figcaption></figure>`).join('')}</main>`);
  await sheet.evaluate(() => Promise.all([...document.images].map((img) => img.decode())));
  writeFileSync(resolve(out, 'contact-sheet.png'), await sheet.screenshot({ fullPage: true }));
  const manifest = matrix || finishes
    ? { renderer: gl, cases: captures.map(({ id, label }) => ({ id, label })) }
    : { renderer: gl, shapeIds: captures.map(({ id }) => id) };
  writeFileSync(resolve(out, 'manifest.json'), JSON.stringify({ ...manifest, view, bundle: hash }, null, 2) + '\n');
  await sheet.close();
  console.log(`sheet: ${resolve(out, 'contact-sheet.png')}`);
} finally {
  await browser.close();
}

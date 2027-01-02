// Capture the actual built-in scenes used by PresetGallery. Run after the
// library build with `npm run dev -- --port 5183 --strictPort` in app/.
// Chrome uses SwiftShader so committed captures do not depend on a host GPU.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { currentPlayer, withPlayer, holdFrame } from './capture-ready.mjs';
import { captureManifest, MANIFEST } from './preset-capture-manifest.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = process.env.FORMA_DEV_ORIGIN ?? 'http://localhost:5183';
const OUT = resolve(APP, 'public/presets');
mkdirSync(OUT, { recursive: true });

const dist = (file) => import(pathToFileURL(resolve(APP, '../dist', file)).href);
const content = await dist('content/index.js');
const { generateEmbedCode } = await dist('runtime/embed.js');
const { fovForLens } = await dist('scene/framing.js');
const { environmentRegistry } = await dist('registry/instances.js');
content.registerAllContent();
await currentPlayer(ORIGIN + '/embed/forma.js');

const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const probe = await browser.newPage();
  const gl = await probe.evaluate(() => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('webgl');
    const ext = ctx?.getExtension('WEBGL_debug_renderer_info');
    return ext ? ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
  });
  await probe.close();
  if (!/swiftshader/i.test(gl)) throw new Error(`Expected SwiftShader, got ${gl}`);

  const presets = content.builtInPresets();
  const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1]?.split(',') : null;
  if (only && only.some(id => !presets.some(preset => preset.id === id))) {
    throw new Error(`Unknown preset in --only: ${only.join(',')}`);
  }
  for (const preset of presets) {
    if (only && !only.includes(preset.id)) continue;
    const page = await browser.newPage({ viewport: { width: 480, height: 300 }, reducedMotion: 'reduce' });
    try {
      const errors = [];
      page.on('pageerror', error => errors.push(String(error)));
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      await page.goto(ORIGIN, { waitUntil: 'domcontentloaded' });
      // Use the same framing the editor offers under “Use its shot”.
      // The generic close-up cuts off the pool in Water Study.
      // A gas shot reserves room for the cloud to spread. At the first
      // frame the grains are still together, so use a closer view.
      const shot = preset.composition.matter?.form !== 'gas' && preset.shot;
      const snippet = generateEmbedCode(preset.composition, {
        libraryUrl: `${ORIGIN}/embed/forma.js`,
        assetBase: `${ORIGIN}/`,
        height: '100vh',
        view: shot
          ? {
              fov: fovForLens(shot.lensMm), azimuth: shot.azimuth, elevation: shot.elevation,
              anchor: shot.anchor, fill: shot.fill,
              shadow: preset.tags?.includes('optics') ? { enabled: false, strength: 0, softness: 0 } : undefined,
            }
          : { fill: 0.56, azimuth: 20, elevation: 8 },
      });
      await page.setContent(`<!doctype html><html><body style="margin:0;background:#0c1019">${withPlayer(snippet)}</body></html>`, { waitUntil: 'load' });
      await holdFrame(page, environmentRegistry.require(preset.composition.environmentId).hdrPath);
      if (errors.length) throw new Error(`${preset.id}: ${errors.join('; ')}`);
      await page.screenshot({ path: resolve(OUT, `${preset.id}.png`) });
      console.log(`captured ${preset.id}`);
    } finally {
      await page.close();
    }
  }

  // Review the exact committed assets together at approximately picker size.
  const sheet = await browser.newPage({ viewport: { width: 900, height: 1000 } });
  const tiles = presets.map(preset => {
    const image = readFileSync(resolve(OUT, `${preset.id}.png`)).toString('base64');
    return `<figure><img src="data:image/png;base64,${image}" alt=""><figcaption>${preset.name}</figcaption></figure>`;
  }).join('');
  await sheet.setContent(`<style>body{margin:0;padding:18px;background:#111319;color:#fff;font:13px system-ui}main{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}figure{margin:0}img{display:block;width:100%;border-radius:8px}figcaption{padding:5px}</style><main>${tiles}</main>`);
  await sheet.screenshot({ path: '/tmp/forma-preset-sheet.png', fullPage: true });
  await sheet.close();
  if (!only) {
    writeFileSync(MANIFEST, JSON.stringify(captureManifest(presets), null, 2) + '\n');
    console.log(`wrote ${MANIFEST}`);
  } else {
    console.log('partial capture: manifest unchanged; run a full capture before presets:check');
  }
  console.log('review /tmp/forma-preset-sheet.png');
} finally {
  await browser.close();
}

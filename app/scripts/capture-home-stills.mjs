// Captures the homepage's still images into public/home/: a poster for each composed
// scene (shown before the live scene loads, and instead of it under reduced motion) and
// one image each for solid, liquid and gas.
//
// Run with the dev server up, after a library build:
//   npm run dev -- --port 5183 --strictPort   (in another terminal)
//   node scripts/capture-home-stills.mjs
//   node scripts/capture-home-stills.mjs --scene=into-the-well    (one poster only)
//
// Headless system Chrome on SwiftShader only: a hardware GL context can freeze some
// desktops (see e2e/verify-m3.mjs), and stills from one renderer keep the set consistent.
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { currentPlayer, withPlayer, holdFrame } from './capture-ready.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = process.env.FORMA_DEV_ORIGIN ?? 'http://localhost:5183';
const OUT = resolve(APP, 'public/home');
mkdirSync(OUT, { recursive: true });

const dist = (file) => import(pathToFileURL(resolve(APP, '../dist', file)).href);
const content = await dist('content/index.js');
const { composition } = await dist('content/presets.js');
const { generateEmbedCode } = await dist('runtime/embed.js');
const { environmentRegistry } = await dist('registry/instances.js');
content.registerAllContent();
await currentPlayer(ORIGIN + '/embed/forma.js');

const selected = process.argv.find(a => a.startsWith('--scene='))?.slice('--scene='.length);
const scenes = content.composedScenes().filter(s => selected === undefined || s.id === selected);
if (!scenes.length) throw new Error(`Unknown scene "${selected}"`);

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const probe = await browser.newPage();
const gl = await probe.evaluate(() => { const c = document.createElement('canvas').getContext('webgl'); const e = c?.getExtension('WEBGL_debug_renderer_info'); return e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''; });
await probe.close();
if (!/swiftshader/i.test(gl)) { await browser.close(); throw new Error(`not SwiftShader: ${gl}`); }

const save = async (page, name) => {
  await page.screenshot({ path: resolve(OUT, `${name}.jpg`), type: 'jpeg', quality: 84 });
  console.log('wrote', `public/home/${name}.jpg`);
};

// Scene posters, 16:9. Use the same rest frame as the standalone page
// with reduced motion, independent of how fast the renderer can run.
const wide = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
for (const scene of scenes) {
  await wide.goto(`${ORIGIN}/scenes/${scene.id}.html`, { waitUntil: 'load' });
  await holdFrame(wide, environmentRegistry.require(scene.composition.environmentId).hdrPath);
  await save(wide, `scene-${scene.id}`);
}
await wide.close();

// The three forms, square, on Deep Space with atmosphere.
const forms = {
  solid: { form: 'solid', disperse: 0 },
  liquid: { form: 'liquid', disperse: 0.53 },
  gas: { form: 'gas', disperse: 0.66 },
};
const square = await browser.newPage({ viewport: { width: 640, height: 640 }, reducedMotion: 'reduce' });
for (const [name, matter] of Object.entries(selected ? {} : forms)) {
  const scene = { ...composition({ shapeId: 'soft-blob', materialId: process.env.FORM_MATERIAL ?? 'metal', environmentId: 'deep-space', matter: { ...matter, motion: 'manual', cursor: 'off' } }), atmosphere: { haze: 0.5, dust: 0.5 } };
  // Keep room for the pool to spread below the original centre.
  const view = { fill: 0.5, azimuth: 24, elevation: 8, anchor: { x: 0.5, y: name === 'liquid' ? 0.36 : 0.5 } };
  const snippet = generateEmbedCode(scene, { libraryUrl: `${ORIGIN}/embed/forma.js`, assetBase: `${ORIGIN}/`, height: '100vh', view });
  await square.setContent(`<!doctype html><body style="margin:0;background:#05060c">${withPlayer(snippet)}</body>`, { waitUntil: 'load' });
  await holdFrame(square);
  await save(square, `form-${name}`);
}
await browser.close();

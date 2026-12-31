// Build the library first. Run from app/ with node e2e/verify-liquid.mjs.
// Optionally pass shape IDs or set FORMA_LIQUID_FRAMES to save the transparent PNGs.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { builtInPresets, registerAllContent } from '../../dist/content/index.js';
import { shapeRegistry } from '../../dist/index.js';

registerAllContent();
const { version } = JSON.parse(await readFile(new URL('../../package.json', import.meta.url)));
const script = new URL(`../../dist/forma.browser.v${version}.js`, import.meta.url);
const { composition } = builtInPresets().find(p => p.id === 'water-study');
const requested = process.argv.slice(2);
const shapes = requested.length ? requested.map(id => shapeRegistry.require(id)) : shapeRegistry.list();
const out = process.env.FORMA_LIQUID_FRAMES;
if (out) await mkdir(out, { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 320 }, reducedMotion: 'reduce' });
  assert.match(await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '';
  }), /swiftshader/i);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' || /Shader Error|GL_INVALID/.test(m.text())) errors.push(m.text());
  });
  await page.context().setOffline(true);
  await page.setContent('<!doctype html><style>body{margin:0}main{height:100vh}</style><main></main>');
  await page.addScriptTag({ content: await readFile(script, 'utf8') });
  await page.evaluate(async scene => {
    // Keep the floor out of the alpha count. A missing pool should fail
    // even if its shadow still covers thousands of pixels.
    window.player = Forma.embed(document.querySelector('main'), scene, {
      lazy: false, current: false,
      view: {
        fov: 49, elevation: 19, azimuth: 25, fill: 0.45, anchor: { x: 0.5, y: 0.4 },
        backdrop: 'transparent', shadow: { enabled: false, strength: 0.45, softness: 0.5 },
      },
    });
    await player.ready;
    player.pause();
  }, composition);
  for (const shape of shapes) {
    const counts = [];
    for (const percent of [16, 52, 93]) {
      const scene = {
        ...composition, shapeId: shape.id, shapeParams: shape.defaultParameters,
        matter: { ...composition.matter, form: 'liquid', motion: 'manual', cursor: 'off', density: 'low', disperse: percent / 100 },
      };
      const frame = await page.evaluate(({ scene, save }) => {
        // Sample the final pass in this same task. WebGL can discard its
        // drawing buffer before a later screenshot.
        const runtime = player.runtime;
        runtime.applyComposition(scene);
        runtime.update(0, 0);
        runtime.composer.render(0);
        const gl = runtime.renderer.getContext();
        const { drawingBufferWidth: w, drawingBufferHeight: h } = gl;
        const pixels = new Uint8Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        let area = 0;
        for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 4) area++;
        return {
          size: [w, h], clear: pixels[3] === 0 && pixels.at(-1) === 0, area,
          error: gl.getError(), state: runtime.matterState,
          png: save ? runtime.renderer.domElement.toDataURL().split(',')[1] : undefined,
        };
      }, { scene, save: !!out });
      const name = shape.id + '-' + percent;
      assert.deepEqual(errors, [], name);
      assert.equal(frame.error, 0, name);
      assert.deepEqual(frame.state, { form: 'liquid', disperse: percent / 100 }, name);
      assert.deepEqual(frame.size, [390, 320], name);
      assert(frame.clear && frame.area > 500, name + ' has no readable transparent silhouette');
      counts.push(frame.area);
      if (out) await writeFile(join(out, name + '.png'), Buffer.from(frame.png, 'base64'));
    }
    console.log(shape.id, ...counts);
  }
  await page.evaluate(() => player.dispose());
  assert.deepEqual(errors, []);
  console.log(shapes.length, 'shapes at three points in the melt');
} finally {
  await browser.close();
}

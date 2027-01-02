// Build the library first. Run from app/ with node e2e/verify-liquid.mjs.
// Optionally pass shape IDs or set FORMA_LIQUID_FRAMES to save the transparent PNGs.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { builtInPresets, registerAllContent } from '../../dist/content/index.js';
import { materialRegistry, shapeRegistry } from '../../dist/index.js';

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
  if (shapes.some(shape => shape.id === 'spring')) await checkCoil(page);
  await checkDarkFloors(page);
  assert.deepEqual(errors, []);
  console.log(shapes.length, 'shapes at three points in the melt');
} finally {
  await browser.close();
}

// A positive pixel difference can hide a floor that lights up. Test
// whether the contact actually darkens each backdrop. The editor test
// also switches Courtyard after its real HDR finishes loading.
async function checkDarkFloors(page) {
  const sphere = { shapeId: 'sphere', shapeParams: shapeRegistry.require('sphere').defaultParameters };
  const water = {
    ...composition, ...sphere,
    matter: { ...composition.matter, form: 'liquid', motion: 'manual', disperse: 0.72, cursor: 'off', density: 'low' },
  };
  const metal = { ...water, matter: undefined, materialId: 'chrome', materialParams: materialRegistry.require('chrome').defaultParameters };
  await page.evaluate(async scene => {
    window.player = Forma.embed(document.querySelector('main'), scene, {
      lazy: false, current: false, view: { fov: 40, elevation: 14, fill: 0.46, anchor: { x: 0.5, y: 0.4 } },
    });
    await player.ready;
    player.pause();
  }, metal);
  for (const environmentId of ['courtyard', 'midnight', 'deep-space', 'forest-night']) {
    for (const study of [metal, water]) {
      const result = await page.evaluate(scene => {
        const runtime = player.runtime;
        runtime.applyComposition(scene);
        const gl = runtime.renderer.getContext();
        const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
        function sample(enabled) {
          runtime.setContactShadow({ enabled, strength: 0.45, softness: 0.5 });
          runtime.update(0, 0);
          runtime.composer.render(0);
          const pixels = new Uint8Array(w * h * 4);
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          return pixels;
        }
        const on = sample(true);
        const off = sample(false);
        const restored = sample(true).every((value, i) => value === on[i]);
        let lighter = 0, darker = 0;
        for (let i = 0; i < on.length; i += 4) {
          const gain = (on[i] - off[i]) * 0.2126 + (on[i + 1] - off[i + 1]) * 0.7152 + (on[i + 2] - off[i + 2]) * 0.0722;
          if (gain > 8) lighter++;
          if (gain < -1) darker++;
        }
        return { lighter, darker, restored, opaque: on[3] === 255 && off[3] === 255, error: gl.getError() };
      }, { ...study, environmentId, environmentParams: {} });
      const name = environmentId + ' ' + study.materialId;
      assert.equal(result.error, 0, name);
      assert(result.opaque, name + ' lost its background');
      assert(result.restored, name + ' changed after restoring its shadow');
      assert.equal(result.lighter, 0, name + ' casts light onto the floor');
      assert(result.darker > 100, name + ' has no contact shadow');
      console.log(name, result);
    }
  }
  await page.evaluate(() => player.dispose());
}

// Look through the turns head-on. Area alone would accept a single
// solid cylinder. Count columns with at least three bands of liquid
// separated by gaps, ignoring isolated pixels on the edge.
async function checkCoil(page) {
  const spring = {
    ...composition, shapeId: 'spring', shapeParams: shapeRegistry.require('spring').defaultParameters,
    matter: { ...composition.matter, form: 'liquid', motion: 'manual', cursor: 'off', density: 'low', disperse: 0.16 },
  };
  const samples = await page.evaluate(async scene => {
    const p = Forma.embed(document.querySelector('main'), scene, {
      lazy: false, current: false,
      view: {
        fov: 49, elevation: 0, azimuth: 25, fill: 0.57,
        backdrop: 'transparent', shadow: { enabled: false, strength: 0.45, softness: 0.5 },
      },
    });
    await p.ready;
    p.pause();
    const runtime = p.runtime;
    const gl = runtime.renderer.getContext();
    const { drawingBufferWidth: w, drawingBufferHeight: h } = gl;
    const pixels = new Uint8Array(w * h * 4);
    const samples = [];
    for (const percent of [16, 30, 46, 100]) {
      runtime.applyComposition({ ...scene, matter: { ...scene.matter, disperse: percent / 100 } });
      runtime.update(0, 0);
      runtime.composer.render(0);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      let open = 0;
      for (let x = 0; x < w; x++) {
        let bands = 0, liquid = 0, clear = 0, inside = false;
        for (let y = 0; y < h; y++) {
          if (pixels[(y * w + x) * 4 + 3] > 4) {
            clear = 0;
            if (++liquid === 3 && !inside) { bands++; inside = true; }
          } else {
            liquid = 0;
            if (++clear === 3) inside = false;
          }
        }
        if (bands >= 3) open++;
      }
      samples.push({ percent, open, error: gl.getError() });
    }
    p.dispose();
    return samples;
  }, spring);
  console.log('Spring columns with open gaps', samples.map(s => s.open).join(' '));
  for (const sample of samples) {
    assert.equal(sample.error, 0);
    if (sample.percent === 100) assert(sample.open < 5, 'Strands should reach the pool');
    else assert(sample.open >= (sample.percent === 46 ? 15 : 45), 'The coil fused at ' + sample.percent + '%');
  }
}

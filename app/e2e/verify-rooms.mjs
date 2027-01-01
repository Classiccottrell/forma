// Run from app/ after the library build. Uses the local player and the
// four bundled HDR files offline. Pass room IDs to inspect a subset.
import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { registerAllContent } from '../../dist/content/index.js';
import { composition } from '../../dist/content/presets.js';
import { environmentRegistry } from '../../dist/index.js';
import { bundleHash } from '../scripts/preset-capture-manifest.mjs';

registerAllContent();
const ids = process.argv.slice(2);
const rooms = ids.length ? ids.map(id => environmentRegistry.require(id)) : environmentRegistry.list();
const out = process.env.FORMA_ROOM_FRAMES;
if (out) await mkdir(out, { recursive: true });
const version = JSON.parse(await readFile(new URL('../../package.json', import.meta.url))).version;
const script = await readFile(new URL(`../../dist/forma.browser.v${version}.js`, import.meta.url), 'utf8');
const files = {};
for (const { hdrPath } of rooms) {
  if (!hdrPath) continue;
  const data = await readFile(new URL('../public/environments/' + hdrPath, import.meta.url));
  files['environments/' + hdrPath] = 'data:application/octet-stream;base64,' + data.toString('base64');
}

function subject(kind, environmentId) {
  return composition({
    environmentId, shapeId: 'sphere', shapeOverrides: { detail: 5 },
    materialId: kind === 'chrome' ? 'chrome' : 'glass',
    materialOverrides: {
      glass: { color: '#f8ffff', thickness: 2.8, transmission: 1 },
      chrome: { color: '#e8ebf2', roughness: 0.15 },
      water: { color: '#f9fefe', thickness: 1.45, transmission: 1 },
    }[kind],
    matter: kind === 'water' ? {
      form: 'liquid', motion: 'manual', disperse: 0.72, cursor: 'off', density: 'medium',
    } : undefined,
  });
}

const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const evidence = { bundle: bundleHash(), rooms: [], images: [] };
const errors = [];
try {
  // Keep the same runtime from room to room. A fresh renderer per
  // comparison would hide problems in the material and lighting teardown.
  for (const liquid of [false, true]) {
    const page = await browser.newPage({ viewport: { width: 480, height: 300 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(90_000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => {
      if (m.type() === 'error' || /Shader Error|GL_INVALID/.test(m.text())) errors.push(m.text());
    });
    page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()); });
    await page.context().setOffline(true);
    const device = await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      const ext = gl?.getExtension('WEBGL_debug_renderer_info');
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
    });
    assert.match(device, /swiftshader/i);
    await page.setContent('<!doctype html><style>body{margin:0}main{height:100vh}</style><main></main>');
    await page.addScriptTag({ content: script });
    const view = {
      fov: 39.6, elevation: 14, fill: liquid ? 0.46 : 0.58,
      anchor: { x: 0.5, y: liquid ? 1 / 3 : 0.46 },
      shadow: { enabled: true, strength: 0.45, softness: 0.5 },
    };
    const first = subject(liquid ? 'water' : 'glass', rooms[0].id);
    await page.evaluate(async ({ first, view, files }) => {
      window.player = Forma.embed(document.querySelector('main'), first, {
        view, inlineAssets: files, lazy: false, current: false,
      });
      await player.ready;
      player.pause();
    }, { first, view, files });
    for (const room of rooms) {
      if (!liquid) evidence.rooms.push({ id: room.id, label: room.label });
      const captures = [];
      const save = async (name, png) => {
        if (out) await writeFile(join(out, name + '.png'), Buffer.from(png.split(',')[1], 'base64'));
      };
      for (const kind of liquid ? ['water'] : ['glass', 'chrome', 'glass']) {
        const name = room.id + '-' + kind;
        await page.evaluate(next => player.runtime.applyComposition(next), subject(kind, room.id));
        if (room.hdrPath) {
          await page.waitForFunction(() => {
            const r = player.runtime;
            return r.loadedEnvironment && r.scene.environment === r.loadedEnvironment.target.texture;
          });
        }
        const { on, off, background, restored, darker, lighter, body, span, opaque, error } =
          await page.evaluate(sample, liquid);
        assert.deepEqual(errors, [], name);
        assert.equal(error, 0, name + ' WebGL error');
        assert(opaque, name + ' lost the room background');
        assert(restored, name + ' changed after restoring Floor shadow');
        assert(darker > 25, name + ' has no visible shadow');
        if (!liquid) {
          assert(body > 2500, name + ' is indistinguishable from the empty room');
          assert.equal(lighter, 0, name + ' casts light on the floor');
          if (kind === 'glass' && ['gradient-sky', 'paper-warm'].includes(room.id)) {
            assert(span > 35, name + ' has lost the reflections inside the sphere');
          }
        }
        if (captures.length > 0) {
          assert(background === captures[0].background, room.id + ' the empty room changed during the switch');
        }
        if (captures.length === 2) {
          assert(on === captures[0].on && off === captures[0].off, room.id + ' lost the original glass after chrome');
          assert(off !== captures[1].off, room.id + ' chrome and glass match');
          await save(name + '-again', off);
          continue;
        }
        if (!liquid && !captures.length) await save(room.id + '-empty', background);
        captures.push({ on, off, background });
        evidence.images.push({ name, darker, lighter, body, span });
        console.log(name, { darker, lighter, body, span });
        await save(name + '-on', on);
        await save(name + '-off', off);
      }
    }
    await page.evaluate(() => player.dispose());
    await page.close();
    assert.deepEqual(errors, []);
  }
  assert.equal(evidence.images.length, rooms.length * 3);
  if (out) await writeFile(join(out, 'rooms.json'), JSON.stringify(evidence, null, 2) + '\n');
  console.log('Glass, chrome and water passed in', rooms.length, 'rooms.');
} finally {
  await browser.close();
}

// Read the drawing buffer in the same task as the render. Waiting a
// frame here can give a cleared buffer with preserveDrawingBuffer off.
function sample(liquid) {
  const r = player.runtime;
  const gl = r.renderer.getContext();
  const { drawingBufferWidth: w, drawingBufferHeight: h } = gl;
  if (w !== 480 || h !== 300) throw Error('Unexpected frame size for the room comparison');
  function render(enabled, hide = false) {
    r.setContactShadow({ enabled, strength: 0.45, softness: 0.5 });
    r.update(0, 0);
    if (hide) r.mesh.visible = false;
    r.composer.render(0);
    const pixels = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    return pixels;
  }
  const first = render(true);
  const on = gl.canvas.toDataURL();
  const bare = render(false);
  const off = gl.canvas.toDataURL();
  // Use the empty room as the reference for the opaque sphere and
  // clear glass. A visible background can hide a missing object.
  const empty = liquid ? null : render(false, true);
  const background = empty ? gl.canvas.toDataURL() : null;
  const restored = render(true).every((v, i) => v === first[i]);
  let darker = 0, lighter = 0, body = 0, opaque = true;
  for (let i = 0; i < first.length; i += 4) {
    const gain = (first[i] - bare[i]) * 0.2126 + (first[i + 1] - bare[i + 1]) * 0.7152 +
      (first[i + 2] - bare[i + 2]) * 0.0722;
    if (gain > 8) lighter++;
    if (gain < -8) darker++;
    if (first[i + 3] !== 255 || bare[i + 3] !== 255) opaque = false;
    if (empty && Math.max(Math.abs(bare[i] - empty[i]), Math.abs(bare[i + 1] - empty[i + 1]),
      Math.abs(bare[i + 2] - empty[i + 2])) > 12) body++;
  }
  // Sample inside the sphere. A bright outline alone can surround a
  // flat centre. readPixels counts rows from the bottom of the canvas.
  let span = null;
  if (!liquid) {
    const levels = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if ((x - 240) ** 2 + (h - y - 1 - 138) ** 2 > 72 ** 2) continue;
        const i = 4 * (y * w + x);
        levels.push(first[i] * 0.2126 + first[i + 1] * 0.7152 + first[i + 2] * 0.0722);
      }
    }
    levels.sort((a, b) => a - b);
    span = levels[Math.floor(levels.length * 0.98)] - levels[Math.floor(levels.length * 0.02)];
  }
  return { on, off, background, restored, darker, lighter, span, opaque, body: empty ? body : null, error: gl.getError() };
}

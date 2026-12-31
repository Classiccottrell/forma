// Run after the library build against the editor on 5183 or FORMA_DEV_ORIGIN.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const origin = process.env.FORMA_DEV_ORIGIN ?? 'http://127.0.0.1:5183';
const studies = [
  ['knot', 'Ribbon Knot', 'Plates', '72'],
  ['wave', 'Wave Frames', 'Frames', '24'],
  ['iris', 'Iris Stack', 'Opening', '0.8'],
  ['orbit', 'Orbit Rings', 'Rings', '7'],
];
const optics = studies.map(([, name]) => name);
const catalog = [
  'Sphere', 'Box', 'Pill', 'Card', 'Coin', 'Tag', 'Notched Card', 'Torus', 'Icosahedron', 'Soft Blob',
  'Capsule', 'Quartz Crystal', 'Torus Knot', 'Spiral', 'Star', 'Heart', 'Plus', 'Arrow', 'Sparkle', 'Cone',
  'Cylinder', 'Octahedron', 'Dodecahedron', 'Tetrahedron', 'Ring', 'Cross', 'Pyramid', 'Diamond', 'Spring', 'Vase',
  ...optics,
].sort();
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-accelerated-video-decode'],
});
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 640 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(60_000);
  assert.match(await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
  }), /swiftshader/i);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' || /WebGL: INVALID|GL_INVALID|Shader Error/.test(m.text())) errors.push(m.text());
  });
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: '' }));
  await page.addInitScript(() => {
    if (location.protocol.startsWith('http')) localStorage.setItem('forma:onboarding-dismissed', '1');
    // A missed Three.js shader replacement can still compile. Check the code submitted for the editor canvas.
    const hooks = window.__formaShaderHooks = { contactShadow: false, opticsMatter: false };
    const gl = WebGL2RenderingContext.prototype;
    const submit = gl.shaderSource;
    gl.shaderSource = function (shader, source) {
      if (this.canvas.matches?.('.viewport-host canvas')) {
        hooks.contactShadow ||= /gl_FragColor\s*=\s*vec4\(\s*shadowColor\s*,[^;]*fragCoordZ[^;]*\*\s*darkness\s*\)/.test(source);
        hooks.opticsMatter ||= /outgoingLight\s*=\s*opticsSurface\(/.test(source) && source.includes('matterHash(f)');
      }
      return submit.call(this, shader, source);
    };
  });
  const option = name => page.getByRole('option', { name: new RegExp('^' + name + ',') });
  const selected = async name => assert.equal(await option(name).getAttribute('aria-selected'), 'true', name);
  const tab = name => page.getByRole('tab', { name, exact: true }).click();
  const shapes = page.getByRole('listbox', { name: 'shape options' }).getByRole('option');
  const shapeNames = () => shapes.locator('.picker-name').allTextContents();
  async function checkCatalog() {
    assert.equal(await page.getByRole('tab', { name: 'All', exact: true }).getAttribute('aria-selected'), 'true');
    assert.deepEqual((await shapeNames()).sort(), catalog);
  }
  const cinematic = page.getByTestId('cinematic-toggle');
  const pause = page.getByTestId('pause-motion');
  const useShot = page.getByRole('button', { name: 'Use its shot' });
  const study = page.getByLabel('Open a material study');
  const camera = () => page.evaluate(() => window.__formaDebug.camera.position.toArray());
  const checkCamera = async expected => assert((await camera()).every((x, i) => Math.abs(expected[i] - x) < 0.02));
  const saved = async () => JSON.parse(Buffer.from(await page.evaluate(() => history.state.formaScene.slice(7)), 'base64url'));
  async function openLink(hash) {
    await page.goto(origin + '/editor#' + hash);
    await page.waitForFunction(() => !location.hash && window.__formaDebug?.camera && history.state?.formaScene?.startsWith('#scene='));
  }
  async function checkThumbs(images, count) {
    assert.equal(await images.count(), count);
    const distinct = await images.evaluateAll(async imgs => {
      const canvas = new OffscreenCanvas(48, 48);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const samples = new Set();
      for (const img of imgs) {
        img.loading = 'eager';
        await img.decode();
        ctx.clearRect(0, 0, 48, 48);
        ctx.drawImage(img, 0, 0, 48, 48);
        const pixels = ctx.getImageData(0, 0, 48, 48).data;
        if (pixels.some((v, i) => i % 4 !== 3 && v > 70)) samples.add(pixels.join());
      }
      return samples.size;
    });
    assert.equal(distinct, count, 'Each thumbnail must contain its own visible render');
  }
  const undo = () => page.getByRole('button', { name: 'Undo last change' }).click();
  const redo = () => page.getByRole('button', { name: 'Redo last change' }).click();
  async function drag() {
    await page.mouse.move(235, 300);
    await page.mouse.down();
    await page.mouse.move(335, 360, { steps: 3 });
    await page.mouse.up();
  }
  // Exclude editor controls so a moving slider cannot count as a changed render.
  const frame = () => page.screenshot({ clip: { x: 40, y: 120, width: 520, height: 450 } });
  async function rendered(png, transparent = false) {
    const counts = await page.evaluate(async data => {
      const bitmap = await createImageBitmap(await (await fetch(data)).blob());
      const { width, height } = bitmap;
      const ctx = new OffscreenCanvas(width, height).getContext('2d');
      ctx.drawImage(bitmap, 0, 0);
      const rgba = ctx.getImageData(0, 0, width, height).data;
      let bright = 0, edge = 0;
      for (let i = 0; i < width * height; i++) {
        const p = 4 * i;
        if (rgba[p + 3] && Math.max(rgba[p], rgba[p + 1], rgba[p + 2]) > 70) bright++;
        if (i < width || i >= width * (height - 1) || i % width === 0 || i % width === width - 1) edge += rgba[p + 3];
      }
      return { width, height, bright, edge };
    }, 'data:image/png;base64,' + png.toString('base64'));
    assert(counts.bright > 1000, JSON.stringify(counts));
    if (transparent) assert.deepEqual([counts.width, counts.height, counts.edge], [400, 300, 0]);
  }

  // A legacy scene with non-default geometry, lens and finish, before texture fields.
  const legacy = {
    c: {
      shapeId: 'pill', shapeParams: { width: 2, height: 0.6, depth: 0.4, roundness: 0.2, smoothness: 3 },
      materialId: 'chrome', materialParams: { color: '#5b2438', roughness: 0.17 },
      environmentId: 'studio', environmentParams: {}, effectIds: [], effectParams: {},
    },
    v: { fov: 39, zoom: 1.1, azimuth: -25, elevation: 17 },
  };
  await openLink('scene=' + Buffer.from(JSON.stringify(legacy)).toString('base64url'));
  await selected('Pill');
  await selected('Chrome');
  await checkCatalog();
  await drag();
  const original = await camera();
  await cinematic.click();
  await selected('Optics');
  assert.deepEqual((await saved()).c.shapeParams, legacy.c.shapeParams);
  assert.deepEqual(await page.evaluate(() => window.__formaShaderHooks), { contactShadow: true, opticsMatter: true });
  const portrait = await camera();
  assert.notDeepEqual(original, portrait);
  await undo();
  await checkCamera(original);
  await selected('Chrome');
  const restored = await saved();
  assert.deepEqual(restored.c, { ...legacy.c, textureId: 'none', textureParams: {} });
  assert.equal(restored.v.fov, legacy.v.fov);
  assert.equal(restored.v.zoom, legacy.v.zoom);
  await redo();
  await checkCamera(portrait);
  await checkThumbs(shapes.locator('img'), catalog.length);

  // No roll uses this Pill's custom geometry or its -21° elevation, even if it picks Pill.
  const edited = await saved();
  await page.getByTestId('surprise-me-btn').click();
  const surprise = await saved();
  const surpriseCamera = await camera();
  assert.notDeepEqual(surprise.c, edited.c);
  assert.notEqual(surprise.v.elevation, edited.v.elevation);
  assert.notDeepEqual(surpriseCamera, portrait);
  assert.equal(await cinematic.getAttribute('aria-pressed'), 'false');
  await undo();
  assert.deepEqual(await saved(), edited);
  await checkCamera(portrait);
  assert.equal(await cinematic.getAttribute('aria-pressed'), 'true');
  await redo();
  assert.deepEqual(await saved(), surprise);
  await checkCamera(surpriseCamera);
  assert.equal(await cinematic.getAttribute('aria-pressed'), 'false');
  await undo();
  console.log('Surprise me, undo and redo restore composition, camera and Cinematic together.');

  const angles = new Set();
  for (const name of catalog) {
    await option(name).click();
    await selected(name);
    await selected('Optics');
    assert.equal(await cinematic.getAttribute('aria-pressed'), 'true');
    const { v } = await saved();
    assert(v.fill > 0.65 && v.fov <= 21, name + ' did not frame a close shot');
    angles.add([v.azimuth, v.elevation].join());
  }
  assert(angles.size >= 30, 'Original shapes did not get individual angles');
  await openLink('cinematic=knot');
  await selected('Torus Knot');
  const knot = await camera();
  await page.reload();
  await selected('Torus Knot');
  assert.equal(await cinematic.getAttribute('aria-pressed'), 'true');
  await checkCamera(knot);
  assert(await pause.isDisabled());
  await page.goto(origin + '/editor#cinematic=unknown');
  await selected('Torus Knot');
  await checkCamera(knot);
  await cinematic.click();
  assert.equal(await cinematic.getAttribute('aria-pressed'), 'false');
  await option('Card').click();
  await selected('Card');
  await selected('Optics');
  await checkCamera(knot);
  console.log('Legacy edits, manual angle, undo, redo, 34 cinematic shapes, thumbnails and reload passed.');

  for (const [id, name, param, value] of studies) {
    await openLink('preset=optics-' + id);
    await selected(name);
    await selected('Optics');
    await checkCatalog();
    assert.equal(await cinematic.getAttribute('aria-pressed'), 'false');
    assert(Math.abs(await page.evaluate(() => window.__formaDebug.camera.fov) - 20) < 0.001);
    const before = await frame();
    await rendered(before);
    await page.getByRole('slider', { name: param, exact: true }).fill(value);
    assert(!before.equals(await frame()), name + ' geometry did not change');
    await undo();
    console.log(name, 'opens and responds to geometry changes.');
  }
  await undo();
  await selected('Iris Stack');
  await redo();
  await selected('Orbit Rings');
  await page.goto(origin + '/editor#preset=unknown');
  await selected('Orbit Rings');
  await openLink('preset=optics-wave');
  await selected('Wave Frames');

  await study.selectOption('optics-iris');
  await selected('Iris Stack');
  await checkCatalog();
  await tab('Settings');
  const scan = page.getByLabel('Scan', { exact: true });
  assert(await scan.isChecked());
  const iris = await frame();
  await scan.uncheck();
  const plain = await frame();
  assert(!iris.equals(plain), 'Scan did not change the render');
  await page.getByLabel('Shine', { exact: true }).fill('#ff0088');
  const painted = await frame();
  assert(!plain.equals(painted), 'Palette edit did not change the render');
  const front = await camera();
  await drag();
  const turned = await camera();
  assert.notDeepEqual(turned, front);
  assert(!painted.equals(await frame()), 'Still preview did not repaint on drag');
  await page.getByTestId('section-header-presets').click();
  await page.getByTestId('preset-optics-wave').click();
  await selected('Wave Frames');
  await checkCatalog();
  await checkCamera(turned);
  await useShot.click();
  await checkCamera(front);
  await undo();
  await checkCamera(turned);
  assert(await useShot.isVisible());
  await undo();
  await selected('Iris Stack');
  await checkCamera(turned);
  await page.reload();
  await page.locator('.viewport-host canvas').waitFor();
  await selected('Iris Stack');
  await checkCamera(turned);
  await tab('Settings');
  assert.equal(await page.getByLabel('Shine', { exact: true }).inputValue(), '#ff0088');
  assert(!await scan.isChecked());
  await page.getByTestId('reset-camera').click();
  await checkCamera(front);
  console.log('Study, gallery, scan, palette, reduced-motion drag, undo and reload preserve the edited scene.');

  await tab('Library');
  await checkCatalog();
  await option('Sphere').click();
  await selected('Sphere');
  await selected('Optics');
  await rendered(await frame());
  await tab('Optics');
  assert.deepEqual(await shapeNames(), optics);
  const search = page.getByTestId('search-input');
  await search.fill('iris');
  assert.equal(await shapes.count(), 1);
  await search.fill('');
  await shapes.first().press('End');
  await page.keyboard.press('Enter');
  await selected('Orbit Rings');
  await tab('All');
  await checkCatalog();
  console.log('All original shapes stay available by default. Only the Optics tab limits the picker to four.');
  await option('Chrome').click();
  await selected('Chrome');
  await rendered(await frame());
  console.log('Optics on Sphere, search, keyboard and Chrome on Orbit Rings render.');

  await page.getByTestId('reset-composition').click();
  await drag();
  const userPose = await camera();
  await study.selectOption('silver-knot');
  await selected('Torus Knot');
  await selected('Chrome');
  await checkCamera(userPose);
  await page.getByTestId('section-header-presets').click();
  await useShot.click();
  const suggested = await camera();
  assert.notDeepEqual(suggested, userPose);
  await page.getByTestId('section-header-camera').click();
  assert.equal(await page.getByRole('slider', { name: 'Lens' }).inputValue(), '85');
  assert.equal(await page.getByRole('radio', { name: 'Arc' }).getAttribute('aria-checked'), 'true');
  await undo();
  await checkCamera(userPose);
  await redo();
  await checkCamera(suggested);
  console.log('Silver Knot leaves the camera alone until Use its shot. Undo and redo restore each angle.');

  await openLink('cinematic=knot');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByRole('button', { name: 'Resume motion' }).click();
  const moving = (from) => page.waitForFunction(start =>
    window.__formaDebug.camera.position.toArray().some((value, i) => Math.abs(value - start[i]) > 0.04), from);
  await moving(await camera());
  await pause.click();
  const paused = await camera();
  const still = await frame();
  await page.waitForTimeout(300);
  await checkCamera(paused);
  assert(still.equals(await frame()), 'Paused shot changed');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'Still preview' }).waitFor();
  await checkCamera(paused);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByRole('button', { name: 'Resume motion' }).waitFor();
  await checkCamera(paused);
  assert(still.equals(await frame()), 'Changing motion preferences moved a paused shot');
  await drag();
  const orbited = await camera();
  assert.notDeepEqual(paused, orbited);
  assert(!still.equals(await frame()), 'Paused drag did not repaint');
  await pause.click();
  await moving(orbited);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByTestId('guides-toggle').click();
  await page.waitForFunction(() => {
    const guides = document.querySelector('.framing-guides')?.getBoundingClientRect();
    const panel = document.querySelector('.control-panel').getBoundingClientRect();
    return guides?.width > 0 && Math.abs(guides.right - panel.left) < 1;
  });
  console.log('Drift moves, pauses for orbit and resumes. Guides fit the visible scene.');

  await page.getByTestId('section-header-export').click();
  await page.getByTestId('export-width').fill('400');
  await page.getByTestId('export-height').fill('300');
  await page.getByRole('radio', { name: '1×' }).click();
  async function download(id) {
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId(id).click()]);
    return readFile(await file.path());
  }
  const withGuides = await download('export-png-btn');
  await rendered(withGuides, true);
  await page.getByTestId('guides-toggle').click();
  assert(withGuides.equals(await download('export-png-btn')), 'Guides leaked into PNG');
  const html = await download('download-html-btn');
  for (const [id] of studies) {
    await openLink('preset=optics-' + id);
    await rendered(await download('export-png-btn'), true);
  }
  console.log('Cinematic Knot and four study PNGs have visible pixels and transparent borders.');
  await checkThumbs(page.getByTestId('preset-gallery').locator('img'), 18);
  await page.getByTestId('panel-toggle').click();
  for (const [width, height, [id, name]] of [[320, 640, studies[0]], [390, 844, studies[1]], [844, 390, studies[2]]]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(() => document.querySelector('.viewport-host canvas')?.width === innerWidth);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Overflow at ' + width);
    await study.selectOption('optics-' + id);
    await cinematic.click();
    assert.equal(await cinematic.getAttribute('aria-pressed'), 'true');
    await page.getByTestId('panel-toggle').click();
    await selected(name);
    await checkCatalog();
    await page.getByTestId('panel-toggle').click();
  }
  console.log('Study picker and panel fit 320px, 390px and 844px layouts.');
  await page.setViewportSize({ width: 960, height: 640 });
  await page.goto('about:blank');
  await page.context().setOffline(true);
  await page.setContent(html.toString());
  await page.locator('[data-forma-ready] canvas').waitFor();
  const standalone = await page.screenshot();
  await rendered(standalone);
  assert(standalone.equals(await page.screenshot()), 'Downloaded HTML moved under reduced motion');
  await drag();
  assert(!standalone.equals(await page.screenshot()), 'Downloaded HTML did not respond to drag');
  console.log('Downloaded HTML renders and responds to manual drag offline with reduced motion.');
  assert.deepEqual(errors, []);
} catch (error) {
  if (errors.length) console.error(errors.join('\n'));
  throw error;
} finally {
  await browser.close();
}

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const origin = process.env.FORMA_DEV_ORIGIN ?? 'http://127.0.0.1:5194';
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

try {
  const page = await browser.newPage({ viewport: { width: 900, height: 640 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(75_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const device = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '';
  });
  assert.match(device, /swiftshader/i);
  await page.goto(origin + '/editor');
  await page.locator('.viewport-host canvas').waitFor();
  async function open(section) {
    const header = page.getByTestId('section-header-' + section);
    if (await header.getAttribute('aria-expanded') !== 'true') await header.click();
  }
  async function materialTab(name) {
    await open('material');
    const tabs = page.getByRole('tablist', { name: 'Material views' });
    await tabs.getByRole('tab', { name, exact: true }).click();
  }
  async function pick(section, name) {
    if (section === 'material') await materialTab('Library');
    else await open(section);
    const target = page.getByRole('option', { name: new RegExp('^' + name + ',') });
    await target.click();
    assert.equal(await target.getAttribute('aria-selected'), 'true');
  }
  async function sizeExport() {
    await open('export');
    await page.getByTestId('export-width').fill('400');
    await page.getByTestId('export-height').fill('300');
    await page.getByRole('radio', { name: '1×' }).click();
  }
  async function capture(transparent) {
    await open('export');
    await page.getByLabel('Transparent background').setChecked(transparent);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('export-png-btn').click(),
    ]);
    const png = await readFile(await download.path());
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [400, 300]);
    return png.toString('base64');
  }

  const studies = page.getByLabel('Open a material study');
  const melt = page.getByRole('slider', { name: 'Melt position' });
  await studies.selectOption('water-study');
  const shotShortcut = page.getByRole('button', { name: 'Use 50 mm shot' });
  await shotShortcut.press('Enter');
  await shotShortcut.waitFor({ state: 'hidden' });
  assert(await studies.evaluate(el => el === document.activeElement));
  await sizeExport();
  // The editor must not advance the loop before it learns the system
  // wants a still. The first frame should match the Melt control.
  assert.equal(await melt.inputValue(), '0.62');
  const atRest = await capture(true);
  await melt.fill('0.61');
  await melt.fill('0.62');
  assert(atRest === await capture(true), 'Water Study opened at a different position than the Melt control');
  console.log('Still preview opens at the displayed 62% Melt.');
  await melt.fill('0.84');
  await page.waitForFunction(() => window.history.state?.formaScene?.length > 0 &&
    JSON.parse(atob(window.history.state.formaScene.slice(7).replace(/-/g, '+').replace(/_/g, '/'))).c.matter?.disperse === 0.84);
  await page.reload();
  await melt.waitFor();
  assert.equal(await melt.inputValue(), '0.84');
  console.log('Water Study reopens at the saved melt position after refresh.');

  // Make the owner of Pause unambiguous. Changing the composition used to
  // start the scheduler again, even after a person had frozen the scene.
  const pause = page.getByTestId('pause-motion');
  const view = page.locator('#preview-context');
  const preview = () => page.screenshot({ clip: { x: 40, y: 145, width: 460, height: 360 } }).then(bytes => bytes.toString('base64'));
  async function still() {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await pause.textContent(), 'Resume motion');
    const frame = await preview();
    await page.waitForTimeout(220);
    assert(frame === await preview(), 'The paused scene kept changing');
    return frame;
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByRole('button', { name: 'Pause motion' }).click();
  const pool = await still();
  await melt.fill('0.12');
  const drop = await still();
  const movement = await difference(pool, drop);
  assert(movement.brighter + movement.darker > 1000, 'Paused Melt did not repaint the water');
  await view.selectOption('landing');
  await still();
  await view.selectOption('object');
  const held = await still();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'Still preview' }).waitFor();
  assert(held === await preview(), 'The ripple jumped when reduced motion was enabled');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByRole('button', { name: 'Resume motion' }).waitFor();
  assert(held === await still(), 'The ripple moved when reduced motion was disabled');
  console.log('Pause holds across a visible melt edit, preview modes and system motion changes.');

  await open('matter');
  const choose = (group, name) => page.getByRole('radiogroup', { name: group, exact: true })
    .getByRole('radio', { name, exact: true }).click();
  await choose('Form', 'Gas');
  const gas = await still();
  const changed = await difference(held, gas);
  assert(changed.brighter + changed.darker > 1000, 'Paused Gas retained the liquid form');
  await choose('Form', 'Liquid');
  assert(held === await still(), 'Switching back to Liquid lost the held water');
  await choose('Motion', 'Scroll');
  const scroll = page.getByRole('slider', { name: 'Scroll preview' });
  await scroll.fill('0.5');
  const middle = await still();
  await scroll.fill('1');
  const end = await still();
  assert(middle !== end, 'A paused scroll preview did not react to input');
  console.log('A paused form change and scroll edit repaint without advancing the loop.');

  await studies.selectOption('optical-glass');
  await sizeExport();
  const originalGlass = await capture(false);
  await pick('material', 'Chrome');
  await still();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'Still preview' }).waitFor();
  // Let the request finish after the old 750 ms refresh window. With
  // reduced motion there is no frame loop to hide a missed render.
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const hdr = '**/studio-small-01.hdr';
  await page.route(hdr, async route => { await pending; await route.continue(); }, { times: 1 });
  const started = page.waitForRequest(hdr);
  await pick('environment', 'Softbox');
  await started;
  await page.waitForTimeout(1100);
  const fallback = await preview();
  const served = page.waitForResponse(hdr);
  release();
  const response = await served;
  assert(response.ok());
  await response.finished();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const lit = await difference(fallback, await preview());
  assert(lit.brighter + lit.darker > 1000, 'Late HDR did not update the paused frame. ' + JSON.stringify(lit));
  console.log('Softbox repaints on arrival while paused.', lit);
  await pick('material', 'Glass');
  await pick('environment', 'Studio');
  console.log('Chrome, Softbox, Glass and Studio can be selected in sequence.');

  // Compare real exports so a selected menu entry alone cannot pass
  // for a rendered Studio reflection or a visible shadow.
  async function difference(first, second) {
    return page.evaluate(async ([a, b]) => {
      async function pixels(encoded) {
        const blob = await (await fetch('data:image/png;base64,' + encoded)).blob();
        const image = await createImageBitmap(blob);
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, 0, 0);
        image.close();
        return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      }
      const [u, v] = await Promise.all([pixels(a), pixels(b)]);
      let darker = 0, brighter = 0;
      for (let i = 0; i < u.length; i += 4) {
        const change = (v[i] - u[i]) * 0.2126 + (v[i + 1] - u[i + 1]) * 0.7152 + (v[i + 2] - u[i + 2]) * 0.0722;
        if (change > 8) darker++;
        if (change < -8) brighter++;
      }
      return { darker, brighter };
    }, [first, second]);
  }
  const glass = await capture(false);
  assert(originalGlass === glass, 'Changing finish and room lost the Bent Light glass settings');
  await materialTab('Settings');
  const thickness = page.getByRole('slider', { name: 'Thickness', exact: true });
  assert.equal(await thickness.inputValue(), '2.8');
  assert.equal(await page.getByRole('slider', { name: 'Transmission', exact: true }).inputValue(), '1');
  await pick('material', 'Chrome');
  const metal = await capture(false);
  const finish = await difference(glass, metal);
  assert(finish.brighter > 1000 && finish.darker > 500, JSON.stringify(finish));
  await pick('environment', 'Softbox');
  await pick('environment', 'Studio');
  const back = await difference(metal, await capture(false));
  assert.deepEqual(back, { darker: 0, brighter: 0 });
  console.log('Chrome returns to the same Studio highlights after Softbox.', finish);
  // The extra directional lamp used to remain in the scene after
  // leaving Gradient Sky. A bright red lamp makes the leak obvious.
  await pick('environment', 'Gradient Sky');
  await page.getByLabel('Lighting Mode', { exact: true }).selectOption('directional');
  await page.getByLabel('Light Color', { exact: true }).fill('#ff2400');
  await page.getByRole('slider', { name: 'Light Intensity', exact: true }).fill('2');
  await pick('environment', 'Studio');
  await pick('environment', 'Gradient Sky');
  assert.equal(await page.getByLabel('Lighting Mode', { exact: true }).inputValue(), 'directional');
  assert.equal(await page.getByLabel('Light Color', { exact: true }).inputValue(), '#ff2400');
  assert.equal(await page.getByRole('slider', { name: 'Light Intensity', exact: true }).inputValue(), '2');
  await pick('environment', 'Studio');
  assert(metal === await capture(false), 'A lamp from Gradient Sky changed the Studio export');
  console.log('Studio exports the same image after a directional light in Gradient Sky.');
  // A white key produced a red shadow on the nearly black Courtyard
  // floor. Wait for its HDR before comparing only the floor switch.
  const lighting = page.waitForResponse('**/royal_esplanade_512.hdr');
  await pick('environment', 'Courtyard');
  const courtyard = await lighting;
  assert(courtyard.ok());
  await courtyard.finished();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const floor = page.getByLabel('Floor shadow');
  const darkFloor = await capture(false);
  await open('camera');
  await floor.uncheck();
  const glow = await difference(darkFloor, await capture(false));
  assert(glow.darker > 100, 'Courtyard lost its floor shadow. ' + JSON.stringify(glow));
  assert.equal(glow.brighter, 0, 'Switching on a shadow made the dark floor glow. ' + JSON.stringify(glow));
  await open('camera');
  await floor.check();
  await pick('environment', 'Studio');
  assert.deepEqual(await difference(metal, await capture(false)), { darker: 0, brighter: 0 });
  console.log('Courtyard stays dark and Studio keeps its shadow.', glow);
  // Leave a custom finish inactive, load another scene, and step back.
  // Undo needs the set of inactive choices as well as the visible surface.
  await pick('material', 'Glass');
  await materialTab('Settings');
  await thickness.fill('0.6');
  await pick('material', 'Glass');
  await materialTab('Settings');
  assert.equal(await thickness.inputValue(), '0.6');
  await pick('material', 'Chrome');
  await studies.selectOption('silver-knot');
  const undo = page.getByRole('button', { name: 'Undo last change' });
  await undo.click();
  await page.getByRole('button', { name: 'Redo last change' }).click();
  await pick('material', 'Glass');
  await materialTab('Settings');
  assert.equal(await thickness.inputValue(), '1.45', 'The next scene inherited a Glass edit');
  await undo.click();
  await undo.click();
  await pick('material', 'Glass');
  await materialTab('Settings');
  assert.equal(await thickness.inputValue(), '0.6', 'Undo lost the inactive Glass edit');
  console.log('Bent Light keeps its finish and room settings through comparisons and undo.');
  for (const id of ['optical-glass', 'water-study']) {
    await studies.selectOption(id);
    if (id === 'water-study') await melt.fill('0.72');
    const encoded = await capture(true);
    const coverage = await page.evaluate(async (encoded) => {
      const png = await (await fetch('data:image/png;base64,' + encoded)).blob();
      const bitmap = await createImageBitmap(png);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext('2d');
      context.drawImage(bitmap, 0, 0);
      bitmap.close();
      const { width, height } = canvas;
      const rgba = context.getImageData(0, 0, width, height).data;
      let visible = 0;
      let translucent = 0;
      for (let i = 3; i < rgba.length; i += 4) {
        if (rgba[i] > 0) visible++;
        if (rgba[i] > 0 && rgba[i] < 255) translucent++;
      }
      const corners = [0, width - 1, width * (height - 1), width * height - 1].map(i => rgba[4 * i + 3]);
      return { width, height, visible, translucent, corners };
    }, encoded);
    assert.deepEqual([coverage.width, coverage.height], [400, 300]);
    assert.deepEqual(coverage.corners, [0, 0, 0, 0]);
    assert(coverage.visible > 250 && coverage.translucent > 20, JSON.stringify(coverage));
    console.log(id, coverage);
  }
  const shadow = await capture(false);
  await open('camera');
  assert(await floor.isChecked());
  await floor.uncheck();
  const effect = await difference(shadow, await capture(false));
  assert(effect.darker > 2000, 'Most of the shadow is hidden under the pool. ' + JSON.stringify(effect));
  await open('camera');
  await floor.check();
  assert.deepEqual(await difference(shadow, await capture(false)), { darker: 0, brighter: 0 });
  console.log('The Water Study shadow is visible and returns after switching it off.', effect);

  // A fixed-height image cropped the water before the card was selected.
  // Keep all 18 captures intact, including in a narrow, scrolled panel.
  await open('presets');
  const grid = page.getByTestId('preset-gallery');
  for (const [width, height] of [[900, 640], [320, 662]]) {
    await page.setViewportSize({ width, height });
    const photos = await grid.locator('img').evaluateAll(async images => {
      await Promise.all(images.map(img => { img.loading = 'eager'; return img.decode(); }));
      return images.filter(img => {
        const box = img.getBoundingClientRect();
        return getComputedStyle(img).objectFit === 'contain' && box.width > 100 &&
          Math.abs(box.width / box.height - img.naturalWidth / img.naturalHeight) < 0.01;
      }).length;
    });
    assert.equal(photos, 18, 'Every preset needs a complete preview at ' + width);
    assert.equal(await grid.evaluate(el => el.scrollWidth - el.clientWidth), 0);
  }
  await page.getByTestId('preset-water-study').click();
  const useShot = page.getByTestId('shot-offer').getByRole('button', { name: 'Use its shot' });
  await useShot.waitFor();
  // Hit-test the button before any action that scrolls it into view.
  await page.waitForFunction(el => {
    const r = el.getBoundingClientRect();
    return r.top >= 56 && r.bottom <= innerHeight && r.height >= 44 &&
      el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  }, await useShot.elementHandle(), { timeout: 12_000 });
  await useShot.press('Enter');
  await page.getByTestId('panel-toggle').click();
  await melt.waitFor();
  console.log('All 18 previews fit and the camera is reachable from a Water Study card at 320 px.');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}

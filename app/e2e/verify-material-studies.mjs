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
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin + '/editor');
  await page.locator('.viewport-host canvas').waitFor();
  const studies = page.getByLabel('Open a material study');
  const melt = page.getByRole('slider', { name: 'Melt position' });
  await studies.selectOption('water-study');
  await melt.fill('0.84');
  await page.waitForFunction(() => window.history.state?.formaScene?.length > 0 &&
    JSON.parse(atob(window.history.state.formaScene.slice(7).replace(/-/g, '+').replace(/_/g, '/'))).c.matter?.disperse === 0.84);
  await page.reload();
  await melt.waitFor();
  assert.equal(await melt.inputValue(), '0.84');
  console.log('Water Study reopens at the saved melt position after refresh.');

  await studies.selectOption('optical-glass');
  async function pick(section, name) {
    const header = page.getByTestId('section-header-' + section);
    if (await header.getAttribute('aria-expanded') !== 'true') await header.click();
    const target = page.getByRole('option', { name: new RegExp('^' + name + ',') });
    await target.click();
    assert.equal(await target.getAttribute('aria-selected'), 'true');
  }
  await pick('material', 'Chrome');
  await pick('environment', 'Softbox');
  await pick('material', 'Glass');
  await pick('environment', 'Studio');
  console.log('Chrome, Softbox, Glass and Studio can be selected in sequence.');

  const exportPanel = page.getByTestId('section-header-export');
  if (await exportPanel.getAttribute('aria-expanded') !== 'true') await exportPanel.click();
  await page.getByTestId('export-width').fill('400');
  await page.getByTestId('export-height').fill('300');
  await page.getByRole('radio', { name: '1×' }).click();
  for (const id of ['optical-glass', 'water-study']) {
    await studies.selectOption(id);
    if (id === 'water-study') await melt.fill('0.72');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('export-png-btn').click(),
    ]);
    const bytes = await readFile(await download.path());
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
    }, bytes.toString('base64'));
    assert.deepEqual([coverage.width, coverage.height], [400, 300]);
    assert.deepEqual(coverage.corners, [0, 0, 0, 0]);
    assert(coverage.visible > 250 && coverage.translucent > 20, JSON.stringify(coverage));
    console.log(id, coverage);
  }
  // A fixed-height image cropped the water before the card was selected.
  // Keep all 18 captures intact, including in a narrow, scrolled panel.
  const presets = page.getByTestId('section-header-presets');
  if (await presets.getAttribute('aria-expanded') !== 'true') await presets.click();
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
  assert(await useShot.evaluate(el => {
    const r = el.getBoundingClientRect();
    return r.height >= 44 && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  }), 'The proposed camera needs to be usable without scrolling past every preset');
  await useShot.press('Enter');
  await page.getByTestId('panel-toggle').click();
  await melt.waitFor();
  console.log('All 18 previews fit and the camera is reachable from a Water Study card at 320 px.');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}

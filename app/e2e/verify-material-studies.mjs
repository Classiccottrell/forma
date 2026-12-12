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
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}

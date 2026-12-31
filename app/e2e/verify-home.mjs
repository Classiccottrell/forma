// Production homepage smoke test. Run against `npm run preview -- --port 5183`.
import { chromium } from 'playwright';

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const base = 'http://127.0.0.1:5183/';
let failures = 0;
const check = (name, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) failures++; };

for (const [name, width, height] of [['desktop', 1440, 900], ['tablet', 768, 1024], ['phone', 390, 844], ['narrow', 320, 660]]) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(base);
  await page.getByRole('heading', { name: /3D shapes your visitors/ }).waitFor();
  check(`${name}: main call to action reaches editor`, (await page.getByRole('link', { name: /Open the editor/ }).first().getAttribute('href')) === '/editor');
  check(`${name}: three scene cards are present`, await page.locator('.hp-scene').count() === 3);
  check(`${name}: no horizontal overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.getByRole('button', { name: /Into the Well/ }).click();
  const layout = await page.evaluate(() => {
    const box = (selector) => document.querySelector(selector).getBoundingClientRect();
    const text = box('.hp-hero-copy'), art = box('.hp-stage'), button = box('.hp-button--quiet');
    // The left edge of the focal object sits beyond 38% of the scene.
    return {
      clear: text.top >= art.bottom || text.right < art.left + 0.38 * art.width,
      playback: button.top >= 0 && button.bottom <= innerHeight && button.height >= 44,
    };
  });
  check(`${name}: the headline leaves the stone clear`, layout.clear);
  check(`${name}: playback stays within reach`, layout.playback);
  if (name === 'desktop') {
    check('reduced motion starts with a poster', await page.locator('.hp-frame').count() === 0);
    await page.getByRole('button', { name: 'Run the live scene' }).click();
    const frame = page.frameLocator('.hp-frame');
    await frame.locator('[data-forma-ready]').waitFor({ timeout: 60000 });
    check('desktop: the live hero scene initializes', await page.locator('.hp-frame').count() === 1);
    const hero = page.frames().find(f => f.url().includes('into-the-well.html'));
    await hero.waitForFunction(() => window.__pageCurrent__.body.disperse > 0.08, null, { timeout: 60000 });
    check('Run starts the Matter loop when explicitly requested under reduced motion', (await hero.evaluate(() => window.__pageCurrent__.body.disperse)) > 0);
    check('the trail stays off under reduced motion', !(await hero.locator('[data-lf-wake]').count()));
    const before = await page.locator('.hp-frame').getAttribute('src');
    await page.locator('.hp-scene:not([aria-pressed="true"])').first().click();
    const after = await page.locator('.hp-frame').getAttribute('src');
    check('desktop: scene cards switch the hero', before !== after);
    await page.getByRole('button', { name: 'Stop animation' }).click();
    check('Stop removes the active frame', await page.locator('.hp-frame').count() === 0);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.waitForTimeout(100);
    check('an explicit stop survives a motion change', await page.locator('.hp-frame').count() === 0);
  }
  check(`${name}: no page errors`, errors.length === 0);
  await page.screenshot({ path: `/tmp/forma-home-${name}.png`, fullPage: true });
  await page.close();
}
await browser.close();
console.log(`${failures ? 'FAIL' : 'PASS'} homepage smoke test`);
process.exit(failures ? 1 : 0);

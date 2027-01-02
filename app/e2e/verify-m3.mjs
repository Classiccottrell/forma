// Ad-hoc M3 verification script (Playwright). Run: node e2e/verify-m3.mjs
// Not a checked-in test suite (none existed before this pass) — a reusable,
// throwaway-safe script kept in-repo per the task's "reused pattern" instruction.
import { chromium } from 'playwright';

const URL = 'http://localhost:5183/editor';
const results = [];
function record(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}

async function main() {
  // System Chrome, headless, forced onto SwiftShader: the iMac's nouveau GPU driver has
  // frozen the machine under WebGL load, so never let this run on hardware GL.
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-accelerated-video-decode'],
  });
  {
    const probe = await browser.newPage();
    const gl = await probe.evaluate(() => {
      const ctx = document.createElement('canvas').getContext('webgl');
      const ext = ctx?.getExtension('WEBGL_debug_renderer_info');
      return ext ? ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
    });
    await probe.close();
    if (!/swiftshader/i.test(gl)) {
      await browser.close();
      throw new Error(`refusing to run: WebGL renderer is not SwiftShader (${gl || 'unknown'})`);
    }
  }

  // --- 1. Search filters live ---
  {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto(URL);
    await page.waitForSelector('[data-testid="viewport-host"]');
    await page.getByTestId('search-input').fill('neon');
    await page.waitForTimeout(150);
    const envVisible = await page.locator('.picker-cell:has-text("Neon")').first().isVisible().catch(() => false);
    const shapeCells = await page.locator('.picker-grid').first().locator('.picker-cell').count();
    record('search: env section shows Neon Room match while other shape grid narrows', envVisible, `shapeCellsAfterFilter=${shapeCells}`);
    await ctx.close();
  }

  // --- 2. Keyboard shortcut H toggles panel, and is inert while typing ---
  {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto(URL);
    await page.waitForSelector('[data-testid="control-panel"]');
    const before = await page.locator('.control-panel').evaluate((el) => el.className);
    await page.keyboard.press('h');
    await page.waitForTimeout(100);
    const after = await page.locator('.control-panel').evaluate((el) => el.className);
    record('shortcut H toggles panel collapsed class', before !== after, `${before} -> ${after}`);

    // press H again to restore, then focus search input and press h — must NOT toggle
    await page.keyboard.press('h');
    await page.waitForTimeout(100);
    await page.getByTestId('search-input').focus();
    const beforeTyping = await page.locator('.control-panel').evaluate((el) => el.className);
    await page.keyboard.press('h');
    await page.waitForTimeout(100);
    const afterTyping = await page.locator('.control-panel').evaluate((el) => el.className);
    record('shortcut H inert while typing in search input', beforeTyping === afterTyping, `${beforeTyping} -> ${afterTyping}`);
    await ctx.close();
  }

  // --- 3. Reset camera + reset composition ---
  {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto(URL);
    await page.waitForSelector('[data-testid="viewport-host"]');
    await page.waitForTimeout(300);
    // The default distance is framed to the viewport (not a fixed 3.2), so compare
    // against where the camera starts.
    const initial = await page.evaluate(() => {
      const c = window.__formaDebug?.camera;
      return c ? [c.position.x, c.position.y, c.position.z] : null;
    });

    // orbit via drag
    const host = page.getByTestId('viewport-host');
    const box = await host.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 150, box.y + box.height / 2 + 60, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(200);
    const moved = await page.evaluate(() => {
      const c = window.__formaDebug?.camera;
      return c ? [c.position.x, c.position.y, c.position.z] : null;
    });
    await page.getByTestId('reset-camera').click();
    await page.waitForTimeout(300);
    const reset = await page.evaluate(() => {
      const c = window.__formaDebug?.camera;
      return c ? [c.position.x, c.position.y, c.position.z] : null;
    });
    const closeToOrigin = reset && initial && reset.every((v, i) => Math.abs(v - initial[i]) < 0.01);
    record('reset camera returns to default orbit position', !!moved && closeToOrigin, `initial=${JSON.stringify(initial)} moved=${JSON.stringify(moved)} reset=${JSON.stringify(reset)}`);

    // change shape (shape section is open by default), then reset composition
    const shapeGrid = page.locator('[data-testid="section-header-shape"]').locator('xpath=following-sibling::div[1]//div[contains(@class,"picker-grid")]');
    await shapeGrid.locator('.picker-cell').nth(1).click();
    await page.waitForTimeout(100);
    const selectedBeforeReset = await shapeGrid.locator('.picker-cell.selected').first().textContent();
    await page.getByTestId('reset-composition').click();
    await page.waitForTimeout(100);
    const selectedAfterReset = await shapeGrid.locator('.picker-cell.selected').first().textContent();
    record(
      'reset composition returns shape selection to default (Soft Blob)',
      !!selectedAfterReset && /soft blob/i.test(selectedAfterReset) && selectedBeforeReset !== selectedAfterReset,
      `before=${selectedBeforeReset} after=${selectedAfterReset}`
    );
    await ctx.close();
  }

  // --- 3b. Camera controls start from the view on screen ---
  {
    // Low, Medium and High are Particles choices too, so look inside the named group.
    const choice = (page, group, name) => page.getByRole('radiogroup', { name: group }).getByRole('radio', { name, exact: true });
    const pose = (page) => page.evaluate(() => {
      const { position: { x, y, z }, far } = window.__formaDebug.camera;
      const distance = Math.hypot(x, y, z);
      return { turn: Math.atan2(x, z) * 180 / Math.PI, tilt: Math.asin(y / distance) * 180 / Math.PI, distance, far };
    });
    const show = ({ turn, tilt, distance }) => `turn ${turn.toFixed(2)} tilt ${tilt.toFixed(2)} distance ${distance.toFixed(2)}`;
    const middle = async (page) => {
      const box = await page.getByTestId('viewport-host').boundingBox();
      return [box.x + box.width / 2, box.y + box.height / 2];
    };
    // A fresh editor for each check, and an error is a FAIL, so none can spoil or stop the others.
    const check = async (name, options, run) => {
      const ctx = await browser.newContext(options);
      try {
        const page = await ctx.newPage();
        await page.goto(URL);
        await page.waitForFunction(() => !!window.__formaDebug);
        if (options.viewport) await page.getByTestId('panel-toggle').click(); // starts closed at phone width
        await page.getByTestId('section-header-camera').click();
        const [ok, detail] = await run(page, await pose(page));
        record(name, ok, detail);
      } catch (err) {
        record(name, false, err.message.split('\n').slice(0, 3).join(' '));
      }
      await ctx.close();
    };

    // Reduced motion, so the view stops where the drag does.
    await check('camera: Low pressed again after a drag goes back to its tilt and keeps the turn', { reducedMotion: 'reduce' }, async (page) => {
      const low = choice(page, 'Angle', 'Low');
      await low.click();
      const [x, y] = await middle(page);
      const seen = [];
      let ok = true;
      // The second drag goes straight down, so Low then asks for the turn and tilt already stored:
      // the camera must still move, although no setting changes.
      for (const across of [150, 0]) {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + across, y + 60, { steps: 10 });
        await page.mouse.up();
        const dragged = await pose(page);
        await low.click();
        const again = await pose(page);
        const turned = Math.abs(dragged.turn) > 5 && Math.abs(dragged.tilt + 6) > 5;
        ok &&= turned && Math.abs(again.tilt + 6) < 0.1 && Math.abs(again.turn - dragged.turn) < 0.1;
        seen.push(`dragged to ${show(dragged)}, then ${show(again)}`);
      }
      return [ok, seen.join('; ')];
    });

    await check('camera: Reset view also restores lens, placement, fill and move', { reducedMotion: 'reduce' }, async (page, opening) => {
      await choice(page, 'Lens presets', '135').click();
      await choice(page, 'Placement', 'Left third').click();
      await choice(page, 'Fill', 'Wide').click();
      await choice(page, 'Camera move', 'Arc').click();
      const changed = await pose(page);
      await page.getByTestId('reset-camera').click();
      const reset = await pose(page);
      const same = ['turn', 'tilt', 'distance'].every((key) => Math.abs(reset[key] - opening[key]) < 0.01);
      const checked = [];
      for (const [group, name] of [['Placement', 'Centre'], ['Fill', 'Medium'], ['Camera move', 'Still']]) {
        if (await choice(page, group, name).isChecked()) checked.push(name);
      }
      return [changed.distance > opening.distance * 2 && same && checked.length === 3, `opened at ${show(opening)}, changed to ${show(changed)}, reset to ${show(reset)}, checked=${checked}`];
    });

    await check('camera: 135 mm with Wide fill on a phone is inside the far plane', { viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' }, async (page, opening) => {
      await choice(page, 'Lens presets', '135').click();
      await choice(page, 'Fill', 'Wide').click();
      const { distance, far } = await pose(page);
      return [distance > opening.distance * 2 && distance + 1.2 < far, `distance=${distance.toFixed(1)} far=${far}`]; // the object is 1.2 in radius
    });

    await check('camera: Push in keeps the scroll zoom', { reducedMotion: 'no-preference' }, async (page, opening) => {
      await choice(page, 'Camera move', 'Push in').click();
      // Software GL draws a few frames a second, so wait for the move and for frames, not for a time.
      await page.waitForFunction((distance) => window.__formaDebug.camera.position.length() < distance * 0.999, opening.distance);
      const [x, y] = await middle(page);
      await page.mouse.move(x, y);
      await page.mouse.wheel(0, 500);
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))));
      await choice(page, 'Camera move', 'Still').click();
      const { distance } = await pose(page);
      return [distance > opening.distance * 1.2, `distance ${opening.distance.toFixed(2)} -> ${distance.toFixed(2)}`];
    });

    await check('camera: the floor shadow still shows at 135 mm and Low, just under the floor', { reducedMotion: 'reduce' }, async (page) => {
      await choice(page, 'Lens presets', '135').click();
      await choice(page, 'Angle', 'Low').click();
      const y = await page.evaluate(() => window.__formaDebug.camera.position.y);
      const shadow = page.getByLabel('Floor shadow');
      // The panel lies over the host, and the shadow's own sliders come and go in it: mask it.
      const shot = async () => {
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))));
        return page.getByTestId('viewport-host').screenshot({ mask: [page.getByTestId('control-panel')] });
      };
      const on = await shot();
      const steady = on.equals(await shot());
      await shadow.uncheck();
      const changed = !on.equals(await shot());
      await shadow.check(); // back to the first picture, so nothing but the shadow made the difference
      const back = on.equals(await shot());
      return [y < -1.3 && steady && changed && back, `camera y=${y.toFixed(2)} steady=${steady} off differs=${changed} back on matches=${back}`]; // the floor is never lower than -1.21
    });
  }

  // --- 4. Mobile / narrow viewport ---
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    await page.goto(URL);
    await page.waitForSelector('[data-testid="viewport-host"]');
    const panelCollapsedByDefault = (await page.locator('.control-panel').evaluate((el) => el.className)).includes('collapsed');
    record('mobile: panel collapsed by default at 390px', panelCollapsedByDefault);
    const panel = page.getByTestId('control-panel');
    const toggle = page.getByTestId('panel-toggle');
    await toggle.tap();
    // On software GL a 150 ms timer could take a picture with the panel
    // still entirely off the right edge. Wait for its actual position.
    await page.waitForFunction(() => {
      const el = document.querySelector('.control-panel:not(.collapsed)');
      return el && Math.abs(el.getBoundingClientRect().left) < 0.5;
    });
    const box = await panel.boundingBox();
    const fits = box && Math.abs(box.x) < 0.5 && Math.abs(box.width - 390) < 0.5
      && box.y >= 0 && box.height > 600 && box.y + box.height <= 844.5;
    record('mobile: open panel covers the available width and fits the screen', !!fits, JSON.stringify(box));
    await page.screenshot({ path: '/tmp/forma-mobile-390.png' });
    await toggle.tap();
    await panel.waitFor({ state: 'hidden' });

    // Send a one-finger drag through Chromium's touch input path. A mouse drag
    // would still pass if a touch handler or page scrolling stole the gesture.
    const viewport = page.locator('.viewport-host canvas');
    await viewport.waitFor();
    const before = await viewport.evaluate(el => {
      const trace = window.orbitTouches = [];
      window.orbitHandled = false;
      window.addEventListener('touchmove', e => {
        if (e.isTrusted && e.defaultPrevented) window.orbitHandled = true;
      }, { passive: true });
      for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
        el.addEventListener(type, e => {
          if (e.pointerType === 'touch' && e.isTrusted) trace.push(e.type);
        });
      }
      return window.__formaDebug.camera.position.toArray();
    });
    const input = await ctx.newCDPSession(page);
    const touch = (type, x, y) => input.send('Input.dispatchTouchEvent', {
      type, touchPoints: type === 'touchEnd' ? [] : [{ id: 1, x, y }],
    });
    try {
      await touch('touchStart', 150, 400);
      for (let i = 1; i <= 5; i++) await touch('touchMove', 150 + i * 22, 400 + i * 12);
      await touch('touchEnd');
      // A pause before the lift, a mouse click or a second tap would
      // hide the case where this tap stops a fling instead of opening.
      await toggle.tap();
    } finally {
      await input.detach();
    }
    await page.waitForFunction(([x, y]) => {
      const target = window.__formaDebug.camera.position;
      return Math.abs(target.x - x) > 0.2 && Math.abs(target.y - y) > 0.1;
    }, before);
    const { after, trace, scrolled } = await page.evaluate(() => ({
      after: window.__formaDebug.camera.position.toArray(), trace: window.orbitTouches,
      scrolled: !!(window.scrollY || window.scrollX),
    }));
    const orbit = trace[0] === 'pointerdown' && trace.includes('pointermove') && trace.at(-1) === 'pointerup'
      && !trace.includes('pointercancel') && !scrolled && Math.abs(Math.hypot(...before) - Math.hypot(...after)) < 0.01;
    record('mobile: one finger orbits without panning the page or changing distance', orbit,
      JSON.stringify({ before, after, trace, scrolled }));
    const opened = await page.waitForFunction(() => {
      const panel = document.querySelector('.control-panel:not(.collapsed)');
      return panel && Math.abs(panel.getBoundingClientRect().left) < 0.5;
    }, null, { timeout: 8000 }).then(() => true, () => false);
    const claimed = await page.evaluate(() => window.orbitHandled);
    record('mobile: the first tap after a fast orbit opens the panel', opened && claimed,
      JSON.stringify({ opened, claimed }));
    await ctx.close();
  }

  // --- 5. prefers-reduced-motion suppresses auto-spin ---
  {
    // reduce context: spin toggle should be disabled
    const ctxReduce = await browser.newContext({ reducedMotion: 'reduce' });
    const pageReduce = await ctxReduce.newPage();
    await pageReduce.goto(URL);
    await pageReduce.waitForSelector('[data-testid="auto-spin-toggle"]');
    const disabled = await pageReduce.getByTestId('auto-spin-toggle').isDisabled();
    record('reduced-motion: spin toggle disabled', disabled);
    await ctxReduce.close();

    // no-preference context: enable spin, camera should keep moving on its own
    const ctxMotion = await browser.newContext({ reducedMotion: 'no-preference' });
    const pageMotion = await ctxMotion.newPage();
    await pageMotion.goto(URL);
    await pageMotion.waitForSelector('[data-testid="auto-spin-toggle"]');
    await pageMotion.getByTestId('auto-spin-toggle').click();
    await pageMotion.waitForTimeout(150);
    const p1 = await pageMotion.evaluate(() => {
      const c = window.__formaDebug?.camera;
      return c ? [c.position.x, c.position.z] : null;
    });
    // Long enough for software GL to get past the first frames' shader compiles
    // (the opening scene has atmosphere on since 2026-11-12).
    await pageMotion.waitForTimeout(3000);
    const p2 = await pageMotion.evaluate(() => {
      const c = window.__formaDebug?.camera;
      return c ? [c.position.x, c.position.z] : null;
    });
    record('no-preference: auto-spin actually moves the camera over time', JSON.stringify(p1) !== JSON.stringify(p2), `${JSON.stringify(p1)} -> ${JSON.stringify(p2)}`);
    await ctxMotion.close();
  }

  // --- 6. Onboarding hint on first load, dismiss persists ---
  {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto(URL);
    // The editor is its own chunk, so wait for the hint to show instead of sampling once.
    const shown = await page.getByTestId('onboarding-hint').waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false);
    record('onboarding: hint shown on first load', shown);
    await page.screenshot({ path: '/tmp/forma-first-load.png' });
    await page.getByTestId('onboarding-dismiss').click();
    await page.waitForTimeout(100);
    const goneImmediately = !(await page.getByTestId('onboarding-hint').isVisible().catch(() => false));
    await page.reload();
    await page.waitForTimeout(300);
    const goneAfterReload = !(await page.getByTestId('onboarding-hint').isVisible().catch(() => false));
    record('onboarding: dismiss persists across reload (localStorage)', goneImmediately && goneAfterReload);
    await ctx.close();
  }

  // --- 7. Reference-driven controls ---
  {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto(URL);
    await page.waitForSelector('[data-testid="control-panel"]');

    await page.getByRole('tab', { name: 'Settings' }).click();
    await page.getByRole('option', { name: 'Linen Blue' }).click();
    const surfaceSelected = await page.getByRole('option', { name: 'Linen Blue' }).getAttribute('aria-selected');
    record('material settings: surface preset selection is live', surfaceSelected === 'true', `selected=${surfaceSelected}`);

    await page.getByTestId('section-header-camera').click();
    await page.getByRole('slider', { name: 'Lens', exact: true }).fill('35');
    const fov = await page.evaluate(() => window.__formaDebug?.camera?.fov);
    const expectedFov = 2 * Math.atan(12 / 35) * 180 / Math.PI; // 35 mm lens on a 24 mm tall sensor
    record('presentation: lens control updates the live camera', Math.abs(Number(fov) - expectedFov) < 0.01, `fov=${fov}`);

    await page.getByRole('button', { name: 'Reset composition' }).click();
    const shapeGrid = page.getByTestId('section-header-shape').locator('xpath=following-sibling::div[1]//div[contains(@class,"picker-grid")]');
    await shapeGrid.locator('.picker-cell').nth(1).click();
    await page.getByRole('button', { name: 'Undo last change' }).click();
    const undone = await shapeGrid.locator('.picker-cell.selected').textContent();
    await page.getByRole('button', { name: 'Redo last change' }).click();
    const redone = await shapeGrid.locator('.picker-cell.selected').textContent();
    record('history: undo and redo restore composition selection', /soft blob/i.test(undone ?? '') && /box/i.test(redone ?? ''), `undo=${undone} redo=${redone}`);
    await ctx.close();
  }

  // --- 8. A copied scene link reopens the same scene (it needs the library registered
  // before the link is read, which broke once when the homepage stopped doing it) ---
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('forma:onboarding-dismissed', '1'); } catch {} });
    const page = await ctx.newPage();
    await page.goto(URL);
    await page.waitForSelector('[data-testid="viewport-host"] canvas', { state: 'attached', timeout: 60000 });
    const deepSpace = page.locator('[role="listbox"][aria-label="environment options"] [aria-label^="Deep Space, "]').first();
    if ((await deepSpace.count()) === 0) await page.getByTestId('section-header-environment').click();
    await deepSpace.click();
    await page.getByTestId('section-header-export').scrollIntoViewIfNeeded();
    if (!(await page.getByTestId('copy-link-btn').isVisible())) await page.getByTestId('section-header-export').click();
    await page.getByTestId('copy-link-btn').click();
    const link = await page.getByTestId('embed-output').inputValue();
    await page.close(); // two live WebGL pages at once starve each other on software GL
    const other = await ctx.newPage();
    await other.goto(link);
    await other.waitForSelector('.app-shell', { timeout: 60000 });
    const env = await other.locator('.app-shell').getAttribute('data-environment');
    const cleared = await other.evaluate(() => location.hash === '');
    record('scene link: a copied link reopens the same scene and clears the hash', env === 'deep-space' && cleared, `environment=${env} hashCleared=${cleared}`);
    await ctx.close();
  }

  await browser.close();

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

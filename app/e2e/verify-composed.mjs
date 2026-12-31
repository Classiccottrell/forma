// Build both packages, then run node e2e/verify-composed.mjs from app/.
// Uses real browser downloads. Only the live Linefield response is controlled,
// so this also works from a worktree or without network access.
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { preview } from 'vite';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LF = resolve(process.env.LINEFIELD_DOWNLOADS_DIR ?? resolve(APP, 'linefield'));
const OUT = process.env.FORMA_PROOF_DIR ?? mkdtempSync(join(tmpdir(), 'forma-pairing-'));
mkdirSync(OUT, { recursive: true });
const base = process.env.FORMA_BASE ?? '/';
const server = await preview({ root: APP, base, configFile: false, preview: { host: '127.0.0.1', port: 0 } });
const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
const site = origin + base;
const errors = [];
const results = [];
function check(name, pass, detail = '') {
  results.push(!!pass);
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}
async function ready(tab) {
  await tab.locator('[data-forma-ready]').waitFor({ timeout: 60000 });
}
async function snapshot(tab) {
  return tab.evaluate(() => {
    const c = globalThis.__pageCurrent__;
    const el = document.querySelector('[data-forma-composed]');
    const trail = el.querySelector('[data-lf-wake="current"]');
    const pixels = trail?.getContext('2d').getImageData(0, 0, trail.width, trail.height).data;
    const ink = pixels?.some((value, i) => i % 4 === 3 && value > 10);
    return {
      members: c.members.sort().join(), body: c.body, field: !!c.field, palette: !!c.palette,
      mode: c.cursor?.mode, pointer: c.pointer, transparent: getComputedStyle(el).pointerEvents === 'none',
      ink, trail: !!trail, passThrough: !trail || getComputedStyle(trail).pointerEvents === 'none',
    };
  });
}
async function save(tab, testId) {
  const [download] = await Promise.all([tab.waitForEvent('download', { timeout: 60000 }), tab.getByTestId(testId).click()]);
  const name = download.suggestedFilename();
  const path = join(OUT, name);
  await download.saveAs(path);
  return { name, text: readFileSync(path, 'utf8'), url: pathToFileURL(path).href };
}
async function stable(tab) {
  // Compare the actual composite, including WebGL, while both clocks are stopped.
  const a = await tab.screenshot();
  await tab.waitForTimeout(350);
  return a.equals(await tab.screenshot());
}
async function stroke(tab) {
  const { width, height } = tab.viewportSize();
  await tab.mouse.move(width * 0.22, height * 0.60);
  await tab.mouse.move(width * 0.53, height * 0.38, { steps: 8 });
  await tab.mouse.move(width * 0.75, height * 0.49, { steps: 6 });
  await tab.evaluate(() => new Promise(requestAnimationFrame));
}
let browser;
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-accelerated-video-decode'] });
  const probe = await browser.newPage();
  const gl = await probe.evaluate(() => {
    const ctx = document.createElement('canvas').getContext('webgl');
    const ext = ctx?.getExtension('WEBGL_debug_renderer_info');
    return ext ? ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
  });
  await probe.close();
  if (!/swiftshader/i.test(gl)) throw new Error('Expected SwiftShader, got ' + gl);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  ctx.on('page', (tab) => tab.on('pageerror', (error) => errors.push(error.message)));
  await ctx.addInitScript(() => { if (location.protocol === 'http:') localStorage.setItem('forma:onboarding-dismissed', '1'); });
  const editor = await ctx.newPage();
  let mode = 'live', remote = 0, local = 0;
  await editor.route(/\/(funnel|flow-field|grain-field)\.html$/, (route) => {
    const name = new URL(route.request().url()).pathname.split('/').at(-1);
    if (route.request().url() === site + 'linefield/' + name) {
      local++;
      return route.continue();
    }
    remote++;
    if (mode === 'blocked') return route.abort();
    const html = readFileSync(join(LF, name), 'utf8');
    return route.fulfill({ contentType: 'text/html', headers: { 'Access-Control-Allow-Origin': '*' }, body: mode === 'live' ? html : html.replaceAll('__pageCurrent__', '__old__') });
  });
  await editor.goto(site + 'editor');
  await editor.waitForSelector('[data-testid="viewport-host"] canvas');
  const gas = editor.getByRole('radio', { name: 'Gas' });
  if (!(await gas.isVisible())) await editor.getByRole('button', { name: /^Matter/ }).first().click();
  await gas.click();
  await editor.getByLabel('Disperse').fill('0.6');
  if (!(await editor.getByTestId('composed-download-btn').isVisible())) await editor.getByRole('button', { name: /^Export/ }).first().click();
  // Check the actual state change as well as the keyboard focus.
  for (const name of ['Embed height', 'PNG scale', 'linefield piece']) {
    const options = editor.getByRole('radiogroup', { name }).getByRole('radio');
    await options.first().click();
    await editor.keyboard.press('ArrowRight');
    const second = await options.nth(1).isChecked();
    await editor.keyboard.press('ArrowLeft');
    check(name + ' responds to both arrow keys', second && await options.first().isChecked());
  }
  await editor.keyboard.press('ArrowLeft');
  check('background wraps to Funnel', await editor.getByRole('radio', { name: 'Funnel', exact: true }).isChecked());
  const dl = await save(editor, 'composed-download-btn');
  const status = await editor.locator('.status-message').innerText();
  check('editor makes a real download with both layers', dl.name === 'forma-on-funnel.html' && dl.text.includes('__LF_BAKED_VALUES__') && dl.text.includes('Forma.embed('), dl.name);
  check('uses published drawing when valid', remote === 1 && !local && /one file/.test(status) && !/saved with/.test(status), status);
  check('scripts are inline', !/<script src=/.test(dl.text));
  check('the custom page needs no server address', !dl.text.includes(origin));
  check('three named previews and downloads', await editor.locator('.paired-preview').count() === 3 && await editor.locator('.paired-save').count() === 3);
  const header = editor.getByTestId('section-header-export');
  await header.evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
  check('export controls scroll clear of the fixed toolbar', (await header.boundingBox()).y >= 60);
  await editor.locator('#export-composed-title').scrollIntoViewIfNeeded();
  await editor.locator('[aria-labelledby="export-composed-title"]').screenshot({ path: join(OUT, 'export.png') });

  mode = 'old';
  const [popup] = await Promise.all([ctx.waitForEvent('page'), editor.getByRole('button', { name: /Into the Well.*Funnel.*Wake.*Preview/i }).click()]);
  await ready(popup);
  const previewState = await snapshot(popup);
  check('old background falls back in a live preview', local === 1 && await popup.title() === 'Into the Well' && previewState.members === 'forma,linefield' && previewState.mode === 'wake');
  await popup.close();
  mode = 'blocked';
  const well = await save(editor, 'save-scene-into-the-well');
  check('blocked background falls back during download', local === 2 && well.name === 'into-the-well.html' && !/<script src=/.test(well.text) && /saved with/.test(await editor.locator('.status-message').innerText()));
  const riding = await save(editor, 'save-scene-riding-the-current');
  const dust = await save(editor, 'save-scene-thinning-into-dust');
  check('built-in looks omit the exporting host', !well.text.includes(origin) && !riding.text.includes(origin));
  check('Softbox keeps its HDR source', dust.text.includes('"assetBase":"' + site + '"'));
  await editor.close();

  const requests = [];
  await ctx.setOffline(true);
  ctx.on('request', (request) => { if (/^https?:/.test(request.url())) requests.push(request.url()); });
  const file = await ctx.newPage();
  await file.goto(dl.url);
  await ready(file);
  await file.mouse.move(700, 300);
  await file.mouse.move(760, 330, { steps: 5 });
  await file.waitForFunction(() => globalThis.__pageCurrent__.body?.form === 'gas');
  const state = await snapshot(file);
  check('both sides joined the current from disk', state.members === 'forma,linefield');
  check('the object is at the Funnel mouth', Math.abs(state.body.x / 1440 - 0.56) < 0.01 && Math.abs(state.body.y / 900 - 0.3) < 0.01 && Math.abs(state.body.disperse - 0.6) < 0.01, JSON.stringify(state.body));
  check('the field publishes flow and palette', state.field && state.palette);
  check('the pointer reaches the background through the object', state.transparent && state.pointer.active && state.pointer.x === 760);
  await file.close();

  // The untouched exported showcase, entirely offline, including the first frame.
  requests.length = 0;
  const tab = await ctx.newPage();
  await tab.setViewportSize({ width: 1000, height: 640 });
  await tab.goto(well.url);
  await ready(tab);
  await stroke(tab);
  const live = await snapshot(tab);
  check('one cursor, two members and visible ink', live.members === 'forma,linefield' && live.mode === 'wake' && live.field && live.ink && live.pointer.active);
  check('the trail and object are click-through', live.transparent && live.passThrough);
  await tab.screenshot({ path: join(OUT, 'well.png') });
  await tab.keyboard.press('Space');
  check('Space clears Wake and freezes both layers', !(await snapshot(tab)).trail && await stable(tab));
  await tab.setViewportSize({ width: 390, height: 844 });
  await tab.waitForFunction(() => Math.abs(globalThis.__pageCurrent__.body.x / innerWidth - 0.56) < 0.01);
  check('paused resize keeps the object anchored', await stable(tab));
  await tab.keyboard.press('Space');
  await stroke(tab);
  check('Space resumes the saved page', (await snapshot(tab)).ink);
  await tab.screenshot({ path: join(OUT, 'well-phone.png') });
  const command = (action) => tab.evaluate((key) => document.querySelector('[data-forma-composed]').formaPlayer[key](), action);
  await command('pause');
  check('host pause also freezes the field', !(await snapshot(tab)).trail && await stable(tab));
  await tab.emulateMedia({ reducedMotion: 'reduce' });
  await tab.emulateMedia({ reducedMotion: 'no-preference' });
  await stroke(tab);
  check('a motion preference change preserves an explicit pause', !(await snapshot(tab)).trail && await stable(tab));
  await command('resume');
  await stroke(tab);
  check('host resume restores ink', (await snapshot(tab)).ink);
  await tab.emulateMedia({ reducedMotion: 'reduce' });
  await tab.waitForFunction(() => !document.querySelector('[data-lf-wake]'));
  await stroke(tab);
  check('switching reduced motion on clears and holds', !(await snapshot(tab)).trail && await stable(tab));
  await tab.reload();
  await ready(tab);
  await stroke(tab);
  check('initial reduced motion renders a still frame', !(await snapshot(tab)).trail && await stable(tab));
  await tab.emulateMedia({ reducedMotion: 'no-preference' });
  await stroke(tab);
  check('leaving reduced motion restores Wake', (await snapshot(tab)).ink);
  await tab.waitForFunction(() => globalThis.__pageCurrent__.body.disperse > 0.08, null, { timeout: 60000 });
  check('the Matter loop resumes alongside Wake', (await snapshot(tab)).body.disperse > 0);
  await command('dispose');
  const end = await snapshot(tab);
  check('disposal removes the layer and the Forma member', !end.trail && !end.body && !end.mode && end.members === 'linefield');
  check('Into the Well needs no network from disk', requests.length === 0, requests.join(', '));
  await ctx.close();

  for (const [id, cursor] of [['riding-the-current', 'vortex'], ['thinning-into-dust', 'attract'], ['into-the-well', 'wake']]) {
    const scene = await browser.newPage({ viewport: { width: 640, height: 440 } });
    scene.on('pageerror', (error) => errors.push(error.message));
    await scene.goto(site + 'scenes/' + id + '.html');
    await ready(scene);
    await stroke(scene);
    const s = await snapshot(scene);
    check(id + ' uses only its own cursor', s.members === 'forma,linefield' && s.mode === cursor && (cursor === 'wake' ? s.ink : !s.trail));
    await scene.close();
  }
  check('no browser errors', !errors.length, errors.join(' | '));
  console.log(`${results.filter(Boolean).length}/${results.length} checks passed. Files in ${OUT}`);
  if (!results.every(Boolean)) process.exitCode = 1;
} finally {
  await browser?.close();
  server.httpServer.close();
}

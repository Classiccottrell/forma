// A capture needs the served player and the final light on the object.
// A ready scene can still be showing its fallback while the map decodes.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { bundleHash } from './preset-capture-manifest.mjs';

export async function currentPlayer(url) {
  const response = await fetch(url);
  assert(response.ok, url);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.equal(createHash('sha256').update(bytes).digest('hex'), bundleHash(), 'Serve the current browser bundle');
  return bytes;
}

// Keep the player accessible without changing the scene or its camera.
export function withPlayer(html) {
  const markup = html.replace('  Forma.embed(document.', '  window.capturePlayer = Forma.embed(document.');
  assert.notEqual(markup, html, 'Expected a generated Forma embed');
  return markup;
}

export async function holdFrame(page, hdrPath) {
  await page.waitForSelector('[data-forma-ready]', { state: 'attached', timeout: 90_000 });
  await page.evaluate(async () => {
    const player = window.capturePlayer ?? document.querySelector('[data-forma-composed]')?.formaPlayer;
    await player.ready;
    player.pause();
    window.capturePlayer = player;
  });
  if (hdrPath) {
    await page.waitForFunction(() => {
      const runtime = window.capturePlayer.runtime;
      return !!runtime.loadedEnvironment && runtime.loadedEnvironment.target.texture === runtime.scene.environment;
    }, undefined, { timeout: 90_000 });
  }
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

// Fails when a committed preset capture no longer matches its render inputs.
import { readFileSync } from 'node:fs';
import { captureManifest, MANIFEST } from './preset-capture-manifest.mjs';

const saved = JSON.parse(readFileSync(MANIFEST, 'utf8'));
const current = captureManifest(saved.captures);
if (JSON.stringify(saved) !== JSON.stringify(current)) {
  const reasons = [];
  if (saved.sourceHash !== current.sourceHash) reasons.push('source or render asset changed');
  if (saved.bundleHash !== current.bundleHash) reasons.push('browser bundle changed');
  for (let i = 0; i < current.captures.length; i++) {
    if (saved.captures[i]?.sha256 !== current.captures[i].sha256) reasons.push(`${current.captures[i].id}.png changed`);
  }
  throw new Error(`Preset captures are stale: ${reasons.join(', ') || 'manifest changed'}. Run npm run presets:capture after the library build.`);
}
console.log(`Preset captures current: ${current.captures.length}, source ${current.sourceHash.slice(0, 12)}, bundle ${current.bundleHash.slice(0, 12)}`);

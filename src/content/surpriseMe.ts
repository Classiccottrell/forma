import type { Composition, Shot } from '../types.js';
import type { CameraMove } from '../scene/cameraMoves.js';
import { ATMOSPHERE_DEFAULTS } from '../runtime/atmosphereSettings.js';
import { shapeRegistry, materialRegistry, environmentRegistry, effectRegistry } from '../registry/instances.js';

/** "Surprise me" (roadmap §5): a coherent random combination, not a fully unweighted
 * random pick across the cartesian product — pure independent randomness can land on
 * pairings the vision explicitly calls out as looking bad (e.g. `wireframe` material
 * on an already-sparse organic shape, or a reflective material with no environment
 * suited to showing it off). Implemented as small compatibility rule tables consulted
 * only here — `RegistryEntryBase` stays untouched (roadmap §5 option 1). */

// Shapes too visually sparse for a wireframe material to read as anything but noise.
const SPARSE_SHAPES = new Set(['soft-blob', 'spiral', 'ring', 'cross']);

// Materials whose look depends on strong directional/reflective lighting — biased
// toward the two lighting-style environments rather than flat backdrop environments.
const REFLECTIVE_MATERIALS = new Set(['chrome', 'gold', 'copper', 'metal', 'obsidian', 'pearl']);

// Materials that read best against a moody/dark backdrop.
const COOL_MATERIALS = new Set(['glass', 'frosted-glass', 'ice', 'obsidian', 'wireframe', 'rubber']);

// Legibility (R1 P2). Near-black materials vanish into a near-black backdrop, and bloom
// on an already-bright backdrop blows the whole frame out to white. Environments not
// listed count as mid-tone and pass either way, so new ones are safe by default.
const DARK_MATERIALS = new Set(['obsidian', 'rubber', 'carbon']);
const DARK_ENVIRONMENTS = new Set(['midnight', 'forest-night', 'deep-space', 'aurora-atmosphere']);
const BRIGHT_ENVIRONMENTS = new Set(['softbox', 'paper-warm']);
const BLOWOUT_EFFECTS = new Set(['bloom']);

/** False for combinations that come out unreadable: a dark material on a dark
 * backdrop, or bloom on a bright one. */
export function isLegible(c: Pick<Composition, 'materialId' | 'environmentId' | 'effectIds'>): boolean {
  if (DARK_MATERIALS.has(c.materialId) && DARK_ENVIRONMENTS.has(c.environmentId)) return false;
  if (BRIGHT_ENVIRONMENTS.has(c.environmentId) && c.effectIds.some((id) => BLOWOUT_EFFECTS.has(id))) return false;
  return true;
}

// Materials that pair well with a saturated/stylized backdrop.
const STYLIZED_MATERIALS = new Set(['toon', 'neon-plastic', 'velvet']);

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/** Weighted-random environment choice for a given materialId, falling back to a
 * uniform pick across all registered environments if none of the bias rules match
 * (keeps this forward-compatible with new environments added later). */
function pickEnvironmentFor(materialId: string): string {
  const allIds = environmentRegistry.list().map((e) => e.id)
    .filter((id) => isLegible({ materialId, environmentId: id, effectIds: [] }));
  const has = (id: string) => allIds.includes(id);

  let preferred: string[] = [];
  if (REFLECTIVE_MATERIALS.has(materialId)) preferred = ['studio', 'softbox'].filter(has);
  else if (COOL_MATERIALS.has(materialId)) preferred = ['midnight', 'deep-space', 'gradient-sky'].filter(has);
  else if (STYLIZED_MATERIALS.has(materialId)) preferred = ['neon-room', 'sunset'].filter(has);

  return preferred.length > 0 ? pick(preferred) : pick(allIds);
}

/** Generates a valid, registry-resolvable `Composition` biased toward pairings that
 * look intentional. Must run after content registration. `applyComposition` consumes
 * the result directly — no new runtime method needed (roadmap §5). */
export function surpriseMe(): Composition {
  const shapeIds = shapeRegistry.list().map((s) => s.id);
  const materialIds = materialRegistry.list().map((m) => m.id);

  let shapeId = pick(shapeIds);
  let materialId = pick(materialIds);

  // Re-roll material once if it lands on a bad shape/material combo (wireframe + sparse
  // shape) — cheap coherence check, not a full constraint solver.
  if (materialId === 'wireframe' && SPARSE_SHAPES.has(shapeId)) {
    materialId = pick(materialIds.filter((id) => id !== 'wireframe'));
  }

  const environmentId = pickEnvironmentFor(materialId);

  const shapeDef = shapeRegistry.require(shapeId);
  const materialDef = materialRegistry.require(materialId);
  const environmentDef = environmentRegistry.require(environmentId);

  // Effects: bias toward zero or one, never stack several at once (keeps the result
  // readable rather than chaotic) — 50% none, 50% one real effect.
  const realEffectIds = effectRegistry.list().map((e) => e.id).filter((id) => id !== 'none');
  const usableEffectIds = realEffectIds.filter((id) => isLegible({ materialId, environmentId, effectIds: [id] }));
  const effectIds: string[] = Math.random() < 0.5 || usableEffectIds.length === 0 ? [] : [pick(usableEffectIds)];
  const effectParams: Composition['effectParams'] = {};
  for (const id of effectIds) {
    effectParams[id] = { ...effectRegistry.require(id).defaultParameters };
  }

  return {
    shapeId,
    shapeParams: { ...shapeDef.defaultParameters },
    materialId,
    materialParams: { ...materialDef.defaultParameters },
    textureId: 'none',
    textureParams: {},
    environmentId,
    environmentParams: { ...environmentDef.defaultParameters },
    effectIds,
    effectParams,
    // Haze and dust read best against a dark backdrop; add them there half the time.
    ...(DARK_ENVIRONMENTS.has(environmentId) && Math.random() < 0.5 ? { atmosphere: { ...ATMOSPHERE_DEFAULTS } } : {}),
  };
}

// Shots (roadmap §5, Surprise Me rolls shots). Built from the same parts as the preset
// shots: long lenses, the thirds and golden placements, a turn off square-on so flat
// shapes don't read as cut-outs, and a slow move. Palette and form join the roll once
// palettes and the Gas look land.
const SHOT_LENSES = [50, 85, 85, 135];
const SHOT_X = [0.5, 1 / 3, 2 / 3, 0.382, 0.618];
const SHOT_ANGLES = [2, 6, 12, -6];
const SHOT_MOVES: CameraMove[] = ['none', 'drift', 'push', 'arc', 'rise'];

/** A random camera shot for Surprise Me: never square-on, and a low angle only on a
 * long lens, as in the presets. */
export function surpriseShot(): Shot {
  const elevation = pick(SHOT_ANGLES);
  const lensMm = elevation < 0 ? 135 : pick(SHOT_LENSES);
  const x = pick(SHOT_X);
  const azimuth = (Math.random() < 0.5 ? -1 : 1) * (10 + Math.round(Math.random() * 25));
  return { lensMm, azimuth, elevation, anchor: { x, y: 0.5 }, fill: x === 0.5 ? 0.45 : 0.5, move: pick(SHOT_MOVES) };
}

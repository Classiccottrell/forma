import type { Composition, MatterSettings, Preset, Shot } from '../types.js';
import { MATTER_DEFAULTS } from '../runtime/matterSettings.js';
import { lensForFov } from '../scene/framing.js';
import { shapeRegistry, materialRegistry, environmentRegistry, effectRegistry } from '../registry/instances.js';

const PRESET_VERSION = 1;

/** A preset's shape/material/environment/effect params are always built from that
 * definition's *current* `defaultParameters`, optionally overridden per-key — this
 * keeps a preset valid (round-trips through `deserializeComposition`'s key-match
 * check) even as a definition's schema gains/loses params over time, rather than
 * hand-authoring a params object that can silently drift out of sync. */
export function composition(spec: {
  shapeId: string;
  shapeOverrides?: Record<string, Composition['shapeParams'][string]>;
  materialId: string;
  materialOverrides?: Record<string, Composition['materialParams'][string]>;
  environmentId: string;
  effectIds?: string[];
  effectOverrides?: Record<string, Record<string, Composition['shapeParams'][string]>>;
  /** Matter settings, over the defaults. Omit for a plain solid object. */
  matter?: Partial<MatterSettings>;
}): Composition {
  const shapeDef = shapeRegistry.require(spec.shapeId);
  const materialDef = materialRegistry.require(spec.materialId);
  const environmentDef = environmentRegistry.require(spec.environmentId);
  const effectIds = spec.effectIds ?? [];
  const effectParams: Composition['effectParams'] = {};
  for (const id of effectIds) {
    const def = effectRegistry.require(id);
    effectParams[id] = { ...def.defaultParameters, ...(spec.effectOverrides?.[id] ?? {}) };
  }
  return {
    shapeId: spec.shapeId,
    shapeParams: { ...shapeDef.defaultParameters, ...(spec.shapeOverrides ?? {}) },
    materialId: spec.materialId,
    materialParams: { ...materialDef.defaultParameters, ...(spec.materialOverrides ?? {}) },
    textureId: 'none',
    textureParams: {},
    environmentId: spec.environmentId,
    environmentParams: { ...environmentDef.defaultParameters },
    effectIds,
    effectParams,
    ...(spec.matter ? { matter: { ...MATTER_DEFAULTS, ...spec.matter } } : {}),
  };
}

interface PresetSpec {
  id: string;
  name: string;
  tags?: string[];
  spec: Parameters<typeof composition>[0];
  /** A suggested camera, offered in the editor and never applied on its own. Starting
   * values from the cinematic camera spec (long lens, off-centre, a slow move), to tune
   * by eye. */
  shot?: Shot;
}

function optics(id: string, name: string, shapeId: string, materialOverrides?: PresetSpec['spec']['materialOverrides']): PresetSpec {
  return {
    id, name, tags: ['optics'],
    spec: { shapeId, materialId: 'optics', materialOverrides, environmentId: 'midnight' },
    // The original sculptures have their own sway and a baked-in resting pose.
    shot: { lensMm: lensForFov(20), azimuth: 0, elevation: 0, anchor: { x: 0.5, y: 0.5 }, fill: 0.9, move: 'none' },
  };
}

const OPTICS_SCULPTURES = [
  optics('optics-knot', 'Ribbon Knot', 'ribbon-knot'),
  optics('optics-wave', 'Wave Frames', 'wave-frames', { color: '#910901', shine: '#ff9918', fire: '#ff0e05' }),
  optics('optics-iris', 'Iris Stack', 'iris-stack', { color: '#15474a', shine: '#91faf0', fire: '#96ff0a', scan: true }),
  optics('optics-orbit', 'Orbit Rings', 'orbit-rings', { color: '#470994', shine: '#577dff', fire: '#ff0b36' }),
];

/** Curated built-in preset specs — reviewable/extensible without touching runtime
 * code (roadmap §5). Hand-picked combinations chosen for visual coherence: material
 * reflectivity matched to environment, effect chosen to complement the mood. */
const BUILT_IN_PRESET_SPECS: PresetSpec[] = [
  ...OPTICS_SCULPTURES,
  {
    id: 'optical-glass', name: 'Bent Light', tags: ['glass', 'studio'],
    spec: { shapeId: 'torus', materialId: 'glass', materialOverrides: { color: '#f8ffff', transmission: 1, thickness: 2.8 }, environmentId: 'studio' },
    shot: { lensMm: 85, azimuth: -27, elevation: 8, anchor: { x: 0.5, y: 0.5 }, fill: 0.54, move: 'drift' },
  },
  {
    id: 'silver-knot', name: 'Silver Knot', tags: ['metal', 'studio'],
    spec: { shapeId: 'knot', materialId: 'chrome', environmentId: 'studio' },
    shot: { lensMm: 85, azimuth: -20, elevation: 6, anchor: { x: 1 / 3, y: 0.5 }, fill: 0.5, move: 'arc' },
  },
  {
    id: 'water-study', name: 'Water Study', tags: ['water', 'liquid'],
    spec: { shapeId: 'soft-blob', materialId: 'glass', materialOverrides: { color: '#f9fefe', transmission: 1 },
      environmentId: 'studio', matter: { form: 'liquid', disperse: 0.62, motion: 'loop', drive: 'disperse', cursor: 'off' } },
    shot: { lensMm: 50, azimuth: 0, elevation: 14, anchor: { x: 0.5, y: 1 / 3 }, fill: 0.46, move: 'none' },
  },
  {
    // The editor's opening scene (see app defaultComposition), kept as a preset so it is
    // one click away after you have changed everything.
    id: 'chrome-blob-gradient-sky',
    name: 'Chrome Blob',
    tags: ['reflective', 'organic', 'sky'],
    spec: { shapeId: 'soft-blob', materialId: 'chrome', materialOverrides: { color: '#6c929d', roughness: 0.04 }, environmentId: 'gradient-sky' },
    shot: { lensMm: 85, azimuth: 14, elevation: 12, anchor: { x: 0.382, y: 0.5 }, fill: 0.68, move: 'drift' },
  },
  {
    id: 'holographic-gas-midnight',
    name: 'Holographic Gas',
    tags: ['matter', 'gas', 'night'],
    spec: { shapeId: 'soft-blob', materialId: 'holographic', environmentId: 'midnight', matter: { form: 'gas', motion: 'loop' } },
    shot: { lensMm: 35, azimuth: 0, elevation: 8, anchor: { x: 0.5, y: 0.5 }, fill: 0.25, move: 'rise' },
  },
  {
    id: 'liquid-copper-softbox',
    name: 'Copper Melt',
    tags: ['matter', 'liquid', 'studio'],
    spec: {
      shapeId: 'torus',
      materialId: 'copper',
      environmentId: 'softbox',
      matter: { form: 'liquid', disperse: 0.28, cursor: 'attract', strength: 0.55 },
    },
    shot: { lensMm: 50, azimuth: 20, elevation: 12, anchor: { x: 0.5, y: 0.5 }, fill: 0.45, move: 'none' },
  },
  {
    id: 'clay-pill-softbox',
    name: 'Soft Clay Pill',
    tags: ['ui', 'soft', 'studio'],
    spec: { shapeId: 'pill', materialId: 'clay', environmentId: 'softbox' },
    shot: { lensMm: 85, azimuth: 30, elevation: 8, anchor: { x: 2 / 3, y: 0.5 }, fill: 0.5, move: 'push' },
  },
  {
    id: 'ceramic-card-studio',
    name: 'Ceramic UI Card',
    tags: ['ui', 'matte', 'studio'],
    spec: { shapeId: 'card', materialId: 'ceramic', environmentId: 'studio' },
    shot: { lensMm: 85, azimuth: -47, elevation: 15, anchor: { x: 2 / 3, y: 0.5 }, fill: 0.68, move: 'drift' },
  },
  {
    id: 'chrome-badge-studio',
    name: 'Chrome Coin',
    tags: ['ui', 'reflective', 'studio'],
    spec: { shapeId: 'badge', materialId: 'chrome', materialOverrides: { roughness: 0.19 }, environmentId: 'studio' },
    shot: { lensMm: 85, azimuth: 27, elevation: -23, anchor: { x: 0.618, y: 0.5 }, fill: 0.65, move: 'arc' },
  },
  {
    id: 'frosted-notched-card-softbox',
    name: 'Frosted Notched Card',
    tags: ['ui', 'glass', 'softbox'],
    spec: { shapeId: 'notched-card', materialId: 'frosted-glass', materialOverrides: { color: '#edfcff', transmission: 0.97, roughness: 0.27 }, environmentId: 'softbox' },
    shot: { lensMm: 85, azimuth: 28, elevation: 15, anchor: { x: 1 / 3, y: 0.5 }, fill: 0.72, move: 'drift' },
  },
  {
    id: 'ice-blob-sunset',
    name: 'Ice Blob at Sunset',
    tags: ['organic', 'glass', 'warm'],
    spec: { shapeId: 'soft-blob', materialId: 'ice', materialOverrides: { color: '#8ad8ff', transmission: 0.55 }, environmentId: 'sunset' },
    shot: { lensMm: 135, azimuth: 10, elevation: -6, anchor: { x: 0.382, y: 0.5 }, fill: 0.45, move: 'rise' },
  },
  {
    id: 'obsidian-gem-midnight',
    name: 'Obsidian Gem',
    tags: ['faceted', 'reflective', 'moody'],
    spec: { shapeId: 'gem', materialId: 'obsidian', materialOverrides: { color: '#46506a', roughness: 0.14 }, environmentId: 'softbox', effectIds: ['vignette'] },
    shot: { lensMm: 135, azimuth: 36, elevation: -22, anchor: { x: 2 / 3, y: 0.5 }, fill: 0.66, move: 'arc' },
  },
  {
    id: 'toon-star-gradient-sky',
    name: 'Toon Star in Gradient Sky',
    tags: ['stylized', 'playful', 'colorful'],
    spec: { shapeId: 'star', materialId: 'toon', environmentId: 'gradient-sky' },
    shot: { lensMm: 50, azimuth: 15, elevation: 2, anchor: { x: 0.5, y: 0.5 }, fill: 0.5, move: 'drift' },
  },
  {
    id: 'gold-torus-softbox',
    name: 'Gold Torus in Softbox',
    tags: ['reflective', 'metallic', 'studio'],
    spec: { shapeId: 'torus', materialId: 'gold', environmentId: 'softbox' },
    shot: { lensMm: 85, azimuth: 35, elevation: 6, anchor: { x: 0.382, y: 0.5 }, fill: 0.5, move: 'push' },
  },
];

function preset({ id, name, tags, spec, shot }: PresetSpec): Preset {
  return {
    version: PRESET_VERSION, id, name, tags: tags?.slice(),
    composition: composition(spec),
    ...(shot ? { shot: { ...shot, anchor: { ...shot.anchor } } } : {}),
  };
}

/** Builds the curated built-in preset list. Must be called after
 * `registerAllContent()` — resolves each spec's ids against the live registries
 * (`composition()` throws on an unknown id, failing loudly rather than shipping a
 * preset that silently references a nonexistent shape/material/environment/effect). */
export function builtInPresets(): Preset[] {
  return BUILT_IN_PRESET_SPECS.map(preset);
}

const silver = { color: '#161d2b', shine: '#e6edf7', fire: '#91a8c4' };
const copper = { color: '#802607', shine: '#ffcb85', fire: '#ff5415' };
const teal = { color: '#043538', shine: '#75f1dc', fire: '#d9be83' };
const pearl = { color: '#524d72', shine: '#f7efdf', fire: '#87daf6' };
const cobalt = { color: '#071b9a', shine: '#1bd9ff', fire: '#fc520d' };
const ruby = { color: '#740923', shine: '#ffc9ad', fire: '#f32f45' };

// Kept separate from the preset picker. Use the shape's own dimensions and
// let the angle reveal the profile, especially on the thin extrusions.
const PORTRAITS: [
  shapeId: string, palette: typeof silver, lensMm: number, azimuth: number, elevation: number,
  fill: number, move: Shot['move'], x?: number, y?: number,
][] = [
  ['sphere', silver, 135, -18, 6, 0.74, 'push'],
  ['box', cobalt, 85, 29, 24, 0.86, 'drift'],
  ['pill', pearl, 85, -32, -21, 0.86, 'rise'],
  ['card', teal, 85, 36, 27, 0.87, 'drift'],
  ['badge', copper, 135, -31, -27, 0.8, 'rise'],
  ['tab', cobalt, 85, -21, -19, 0.86, 'drift', 0.52],
  ['notched-card', silver, 135, -29, -24, 0.87, 'drift'],
  ['torus', copper, 135, 32, -22, 0.79, 'rise'],
  ['icosahedron', teal, 85, -17, 9, 0.82, 'drift'],
  ['soft-blob', pearl, 85, -34, 12, 0.79, 'push'],
  ['capsule', ruby, 135, 22, -26, 0.84, 'rise'],
  ['gem', silver, 135, -13, 11, 0.86, 'drift'],
  ['knot', cobalt, 85, 12, -8, 0.85, 'drift'],
  ['spiral', copper, 85, 38, 15, 0.85, 'rise', 0.5, 0.47],
  ['star', copper, 135, 26, -14, 0.85, 'drift'],
  ['heart', ruby, 85, -24, 12, 0.79, 'push'],
  ['plus', teal, 85, 31, 19, 0.83, 'rise'],
  ['arrow', cobalt, 135, 25, -16, 0.84, 'drift', 0.47],
  ['sparkle', pearl, 135, 21, -17, 0.86, 'drift'],
  ['cone', teal, 85, 14, 21, 0.86, 'rise', 0.5, 0.44],
  ['cylinder', copper, 85, 16, 28, 0.83, 'rise'],
  ['octahedron', cobalt, 135, -25, 13, 0.82, 'drift'],
  ['dodecahedron', silver, 85, 18, -11, 0.81, 'drift'],
  ['tetrahedron', ruby, 135, -41, -31, 0.87, 'drift', 0.5, 0.45],
  ['ring', teal, 85, 41, 22, 0.8, 'rise'],
  ['cross', silver, 135, -32, -22, 0.85, 'drift'],
  ['pyramid', copper, 85, 14, 19, 0.86, 'rise', 0.5, 0.46],
  ['diamond', pearl, 135, 14, 22, 0.84, 'drift', 0.5, 0.53],
  ['spring', teal, 85, -30, -12, 0.87, 'drift'],
  ['vase', pearl, 135, 21, 13, 0.79, 'push', 0.5, 0.48],
];

/** A complete, opt-in shot for a shape. Call after registerAllContent(). */
export function cinematicStudy(shapeId: string): Preset | undefined {
  const sculpture = OPTICS_SCULPTURES.find(({ spec }) => spec.shapeId === shapeId);
  if (sculpture) return preset(sculpture);
  const portrait = PORTRAITS.find(([id]) => id === shapeId);
  if (!portrait) return undefined;
  const [, materialOverrides, lensMm, azimuth, elevation, fill, move, x = 0.5, y = 0.5] = portrait;
  const shape = shapeRegistry.require(shapeId);
  // Close-ups reveal polygon edges on curves. Keep the catalogue defaults intact.
  const shapeOverrides: Record<string, number> = {};
  if (shapeId === 'sphere') shapeOverrides.detail = 6;
  if (shapeId === 'box') Object.assign(shapeOverrides, { roundness: 0.09, segments: 8 });
  for (const key of ['radialSegments', 'smoothness']) {
    const param = shape.parameterSchema[key];
    if (param?.kind === 'number') shapeOverrides[key] = param.max;
  }
  return preset({
    id: `cinematic-${shapeId}`, name: shape.label, tags: ['cinematic'],
    spec: { shapeId, shapeOverrides, materialId: 'optics', materialOverrides, environmentId: 'midnight' },
    shot: { lensMm, azimuth, elevation, anchor: { x, y }, fill, move },
  });
}

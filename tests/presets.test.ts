import { describe, it, expect } from 'vitest';
import { serializeComposition, deserializeComposition, shapeRegistry, materialRegistry, environmentRegistry, effectRegistry } from '../src/index.js';
import { builtInPresets, cinematicStudy, surpriseMe, surpriseShot, isLegible } from '../src/content/index.js';
import { fovForLens } from '../src/scene/framing.js';
import { ensureHarnessContentRegistered } from './testUtils.js';

ensureHarnessContentRegistered();

describe('built-in presets', () => {
  const presets = builtInPresets();

  it('offers a starting scene for each matter form', () => {
    const forms = new Set(presets.map((preset) => preset.composition.matter?.form ?? 'solid'));
    expect(forms).toEqual(new Set(['solid', 'liquid', 'gas']));
  });

  it('keeps the coin and the frosted card in their intended light', () => {
    const rooms = [
      ['chrome-badge-studio', 'studio'],
      ['frosted-notched-card-softbox', 'softbox'],
    ] as const;
    for (const [id, environment] of rooms) {
      const preset = presets.find(p => p.id === id);
      expect(preset?.composition.environmentId, id).toBe(environment);
      expect(preset?.tags, id).toContain(environment);
    }
  });

  it('every preset id is unique', () => {
    const ids = presets.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('opens with the four Optics studies and their distinct palettes', () => {
    const optics = presets.filter((preset) => preset.tags?.includes('optics'));
    expect(presets.slice(0, 4)).toEqual(optics);
    expect(optics.map(({ id, composition }) => {
      const { shapeId, materialId, environmentId, materialParams } = composition;
      expect([shapeRegistry.require(shapeId).category, materialId, environmentId]).toEqual(['optics', 'optics', 'midnight']);
      return [id, shapeId, materialParams.color, materialParams.shine, materialParams.fire, materialParams.scan];
    })).toEqual([
      ['optics-knot', 'ribbon-knot', '#021aa8', '#0bffe5', '#ff4a0a', false],
      ['optics-wave', 'wave-frames', '#910901', '#ff9918', '#ff0e05', false],
      ['optics-iris', 'iris-stack', '#15474a', '#91faf0', '#96ff0a', true],
      ['optics-orbit', 'orbit-rings', '#470994', '#577dff', '#ff0b36', false],
    ]);
  });

  it('covers the curated UI shape set', () => {
    const shapeIds = new Set(presets.map((p) => p.composition.shapeId));
    for (const shapeId of ['pill', 'card', 'badge', 'notched-card']) {
      expect(shapeIds.has(shapeId)).toBe(true);
    }
  });

  it('every preset composition resolves to valid registry entries', () => {
    for (const preset of presets) {
      expect(() => shapeRegistry.require(preset.composition.shapeId), `preset "${preset.id}" shapeId`).not.toThrow();
      expect(() => materialRegistry.require(preset.composition.materialId), `preset "${preset.id}" materialId`).not.toThrow();
      expect(() => environmentRegistry.require(preset.composition.environmentId), `preset "${preset.id}" environmentId`).not.toThrow();
      for (const effectId of preset.composition.effectIds) {
        expect(() => effectRegistry.require(effectId), `preset "${preset.id}" effectId "${effectId}"`).not.toThrow();
      }
    }
  });

  it('every preset composition round-trips through serialize/deserialize', () => {
    for (const preset of presets) {
      const round = deserializeComposition(serializeComposition(preset.composition));
      expect(round).toEqual(preset.composition);
    }
  });

  it('every preset carries a version and non-empty name', () => {
    for (const preset of presets) {
      expect(preset.version).toBe(1);
      expect(preset.name.length).toBeGreaterThan(0);
    }
  });
});

describe('cinematic studies', () => {
  it('offers a separate, editable Optics shot for each original shape', () => {
    const presets = builtInPresets();
    const originals = shapeRegistry.list().filter((shape) => shape.category !== 'optics');
    const resolution: Record<string, Record<string, number>> = {
      sphere: { detail: 6 }, box: { roundness: 0.09, segments: 8 },
      pill: { smoothness: 8 }, card: { smoothness: 8 }, tab: { smoothness: 8 },
      torus: { radialSegments: 32 }, capsule: { radialSegments: 32 },
      cone: { radialSegments: 32 }, cylinder: { radialSegments: 32 }, vase: { radialSegments: 48 },
    };
    expect(originals).toHaveLength(30);
    for (const shape of originals) {
      const defaults = { ...shape.defaultParameters };
      const study = cinematicStudy(shape.id)!;
      expect(study, shape.id).toBeDefined();
      expect(presets.some((preset) => preset.id === study.id)).toBe(false);
      const { composition, shot } = study;
      expect(composition).toMatchObject({ shapeId: shape.id, materialId: 'optics' });
      expect(composition.shapeParams).toEqual({ ...defaults, ...resolution[shape.id] });
      expect(shape.defaultParameters).toEqual(defaults);
      expect(deserializeComposition(serializeComposition(composition))).toEqual(composition);
      expect(shot!.lensMm).toBeGreaterThanOrEqual(85);
      expect(shot!.lensMm).toBeLessThanOrEqual(135);
      expect(shot!.fill).toBeGreaterThanOrEqual(0.72);
      expect(shot!.fill).toBeLessThanOrEqual(0.87);
      expect(['drift', 'push', 'rise']).toContain(shot!.move);
    }
  });

  it('reuses the four original studio poses without a second camera move', () => {
    for (const preset of builtInPresets().filter((p) => p.tags?.includes('optics'))) {
      expect(cinematicStudy(preset.composition.shapeId)).toEqual(preset);
      expect(fovForLens(preset.shot!.lensMm)).toBeCloseTo(20);
      expect(preset.shot).toMatchObject({ azimuth: 0, elevation: 0, anchor: { x: 0.5, y: 0.5 }, fill: 0.9, move: 'none' });
    }
  });

  it('ignores unrecognised shape ids in links', () => {
    for (const id of ['', 'unknown', 'constructor', '__proto__']) expect(cinematicStudy(id)).toBeUndefined();
  });
});

describe('surpriseMe', () => {
  it('produces a valid, registry-resolvable composition', () => {
    for (let i = 0; i < 20; i++) {
      const c = surpriseMe();
      expect(() => shapeRegistry.require(c.shapeId)).not.toThrow();
      expect(() => materialRegistry.require(c.materialId)).not.toThrow();
      expect(() => environmentRegistry.require(c.environmentId)).not.toThrow();
      for (const effectId of c.effectIds) {
        expect(() => effectRegistry.require(effectId)).not.toThrow();
      }
      expect(() => deserializeComposition(serializeComposition(c))).not.toThrow();
    }
  });

  it('never pairs wireframe material with a sparse shape', () => {
    const SPARSE = new Set(['soft-blob', 'spiral', 'ring', 'cross']);
    for (let i = 0; i < 50; i++) {
      const c = surpriseMe();
      if (c.materialId === 'wireframe') {
        expect(SPARSE.has(c.shapeId)).toBe(false);
      }
    }
  });

  it('never produces an unreadable scene (dark on dark, bloom on a bright sky)', () => {
    expect(isLegible({ materialId: 'obsidian', environmentId: 'midnight', effectIds: [] })).toBe(false);
    expect(isLegible({ materialId: 'carbon', environmentId: 'deep-space', effectIds: [] })).toBe(false);
    expect(isLegible({ materialId: 'chrome', environmentId: 'softbox', effectIds: ['bloom'] })).toBe(false);
    expect(isLegible({ materialId: 'obsidian', environmentId: 'softbox', effectIds: ['vignette'] })).toBe(true);
    expect(isLegible({ materialId: 'glass', environmentId: 'midnight', effectIds: ['bloom'] })).toBe(true);
    expect(isLegible({ materialId: 'chrome', environmentId: 'gradient-sky', effectIds: ['bloom'] })).toBe(true);
    for (let i = 0; i < 400; i++) expect(isLegible(surpriseMe())).toBe(true);
  });

  it('puts clear materials only on backdrops that show them', () => {
    const clear = Array.from({ length: 400 }, surpriseMe).filter((c) => ['glass', 'frosted-glass', 'ice'].includes(c.materialId));
    expect(new Set(clear.map((c) => c.materialId)).size).toBe(3);
    for (const c of clear) expect(['studio', 'aurora-atmosphere', 'courtyard']).toContain(c.environmentId);
  });

  it('produces variation across repeated calls', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const c = surpriseMe();
      seen.add(`${c.shapeId}|${c.materialId}|${c.environmentId}`);
    }
    expect(seen.size).toBeGreaterThan(1);
  });
});

describe('surpriseShot', () => {
  it('rolls a shot from the preset parts: never square-on, low only on a long lens', () => {
    const lenses = new Set<number>();
    for (let i = 0; i < 400; i++) {
      const shot = surpriseShot();
      lenses.add(shot.lensMm);
      expect([50, 85, 135]).toContain(shot.lensMm);
      expect(Math.abs(shot.azimuth)).toBeGreaterThanOrEqual(10);
      expect(Math.abs(shot.azimuth)).toBeLessThanOrEqual(35);
      if (shot.elevation < 0) expect(shot.lensMm).toBe(135);
      expect(shot.anchor.x).toBeGreaterThan(0.3);
      expect(shot.anchor.x).toBeLessThan(0.7);
      expect(shot.fill).toBeGreaterThanOrEqual(0.45);
      expect(['none', 'drift', 'push', 'arc', 'rise']).toContain(shot.move);
    }
    expect(lenses.size).toBe(3);
  });
});

describe('preset shots', () => {
  it('suggest a valid camera for every built-in preset, kept off the composition', async () => {
    const { builtInPresets } = await import('../src/content/presets.js');
    const moves = ['none', 'drift', 'push', 'arc', 'rise'];
    for (const preset of builtInPresets()) {
      const shot = preset.shot!;
      expect(shot, preset.id).toBeDefined();
      expect(shot.lensMm).toBeGreaterThanOrEqual(14);
      expect(shot.lensMm).toBeLessThanOrEqual(200);
      expect(Math.abs(shot.elevation)).toBeLessThanOrEqual(80);
      for (const v of [shot.anchor.x, shot.anchor.y]) expect(v >= 0 && v <= 1).toBe(true);
      expect(shot.fill >= 0.15 && shot.fill <= 0.9).toBe(true); // the range scene links accept
      expect(moves).toContain(shot.move);
      expect(JSON.stringify(preset.composition)).not.toContain('lensMm'); // picking a preset never moves the camera
    }
  });
});

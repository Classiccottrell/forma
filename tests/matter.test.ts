import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import {
  FormaRuntime, serializeComposition, deserializeComposition, parseMatterSettings, MATTER_DEFAULTS, parseAtmosphereSettings, ATMOSPHERE_DEFAULTS,
  shapeRegistry, materialRegistry, environmentRegistry, type Composition, type MatterSettings,
} from '../src/index.js';
import type { MatterLayer } from '../src/runtime/MatterLayer.js';
import { ensureHarnessContentRegistered } from './testUtils.js';

ensureHarnessContentRegistered();

function composition(shapeId = 'sphere', matter?: MatterSettings): Composition {
  return {
    shapeId,
    shapeParams: { ...shapeRegistry.require(shapeId).defaultParameters },
    materialId: 'matte',
    materialParams: { ...materialRegistry.require('matte').defaultParameters },
    textureId: 'none',
    textureParams: {},
    environmentId: 'studio',
    environmentParams: { ...environmentRegistry.require('studio').defaultParameters },
    effectIds: [],
    effectParams: {},
    ...(matter ? { matter } : {}),
  };
}

/** Headless runtime whose renderer answers the size questions the matter layer asks. */
function matterRuntime(): FormaRuntime {
  const renderer = {
    getSize: (v: THREE.Vector2) => v.set(800, 600),
    getDrawingBufferSize: (v: THREE.Vector2) => v.set(800, 600),
    getPixelRatio: () => 1,
  } as unknown as THREE.WebGLRenderer;
  return new FormaRuntime({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(50, 4 / 3, 0.1, 100), renderer });
}

const low = (patch: Partial<MatterSettings> = {}): MatterSettings => ({ ...MATTER_DEFAULTS, density: 'low', ...patch });

describe('matter settings in saved compositions', () => {
  it('round-trips, and a composition without matter stays without it', () => {
    const withMatter = composition('sphere', low({ form: 'liquid', disperse: 0.4, cursor: 'wake' }));
    expect(deserializeComposition(serializeComposition(withMatter)).matter).toEqual(withMatter.matter);
    expect(deserializeComposition(serializeComposition(composition())).matter).toBeUndefined();
  });

  it('fills settings a file leaves out with defaults', () => {
    expect(parseMatterSettings({ form: 'gas' })).toEqual({ ...MATTER_DEFAULTS, form: 'gas' });
  });

  it.each([
    [{ form: 'plasma' }, /form must be one of/],
    [{ disperse: 2 }, /disperse must be a number from 0 to 1/],
    [{ radius: 0 }, /radius must be a number/],
    [{ cursor: 3 }, /cursor must be one of/],
    [{ glow: 1 }, /glow is not a matter setting/],
    [[], /must be an object/],
  ])('rejects %j', (matter, message) => {
    const s = JSON.stringify({ ...composition(), matter });
    expect(() => deserializeComposition(s)).toThrow(message);
  });
});

describe('atmosphere settings in saved compositions', () => {
  it('round-trips, fills missing keys, and stays absent when absent', () => {
    const c = { ...composition(), atmosphere: { haze: 0.3, dust: 0.8 } };
    expect(deserializeComposition(serializeComposition(c)).atmosphere).toEqual({ haze: 0.3, dust: 0.8 });
    expect(parseAtmosphereSettings({ haze: 0.2 })).toEqual({ ...ATMOSPHERE_DEFAULTS, haze: 0.2 });
    expect(deserializeComposition(serializeComposition(composition())).atmosphere).toBeUndefined();
  });

  it.each([[{ haze: 2 }, /haze must be a number from 0 to 1/], [{ fog: 1 }, /fog is not an atmosphere setting/], [[], /must be an object/]])('rejects %j', (atmosphere, message) => {
    expect(() => deserializeComposition(JSON.stringify({ ...composition(), atmosphere }))).toThrow(message);
  });

  it('adds its haze and dust only while on, and removes them on dispose', () => {
    const runtime = matterRuntime();
    const points = () => runtime.scene.children.filter((o) => o instanceof THREE.Points && o.visible).length;
    runtime.applyComposition(composition());
    const base = points();
    runtime.applyComposition({ ...composition(), atmosphere: { haze: 0.5, dust: 0.5 } });
    runtime.update(1 / 60, 0);
    expect(points()).toBe(base + 2);
    runtime.applyComposition(composition());
    expect(points()).toBe(base);
    const before = runtime.scene.children.length;
    runtime.dispose();
    expect(runtime.scene.children.length).toBeLessThan(before);
  });
});

describe('matter layer', () => {
  it('draws nothing and leaves the mesh alone while the composition has no matter', () => {
    const runtime = matterRuntime();
    runtime.applyComposition(composition());
    runtime.updateMatter(1 / 60, 0);
    const points = runtime.scene.children.find((o) => o instanceof THREE.Points)!;
    expect(points.visible).toBe(false);
    expect(runtime.mesh.visible).toBe(true);
    runtime.dispose();
  });

  it('keeps the intact solid clean and draws particles only as they break free', () => {
    const runtime = matterRuntime();
    const solid = (disperse: number) => composition('sphere', low({ form: 'solid', motion: 'manual', disperse, cursor: 'off' }));
    const points = runtime.scene.children.find(o => o instanceof THREE.Points)!;
    runtime.applyComposition(solid(0));
    runtime.updateMatter(0, 0);
    expect(points.visible).toBe(false);
    runtime.applyComposition(solid(0.005));
    runtime.updateMatter(0, 0);
    expect(points.visible).toBe(true);
    const start = formOf(runtime).uniforms.uOpacity.value;
    runtime.applyComposition(solid(0.3));
    runtime.updateMatter(0, 0);
    expect(start).toBeLessThan(formOf(runtime).uniforms.uOpacity.value * 0.1);
    runtime.applyComposition(solid(0));
    runtime.updateMatter(0, 0);
    expect(points.visible).toBe(false);
    runtime.dispose();
  });

  it.each(['scatter', 'wake'] as const)('shows the local %s response until the solid recovers', cursor => {
    const runtime = matterRuntime();
    runtime.applyComposition(composition('sphere', low({ form: 'solid', motion: 'manual', disperse: 0, cursor })));
    const points = runtime.scene.children.find(o => o instanceof THREE.Points)!;
    runtime.updateMatter(0, 0);
    expect(points.visible).toBe(false);
    runtime.setMatterPointer({ x: 0, y: 0 });
    runtime.updateMatter(1 / 60, 1 / 60);
    expect(points.visible).toBe(true);
    runtime.setMatterPointer(null);
    runtime.updateMatter(1 / 60, 2 / 60);
    expect(points.visible).toBe(true);
    for (let i = 3; i <= 200; i++) runtime.updateMatter(1 / 60, i / 60);
    expect(points.visible).toBe(false);
    runtime.dispose();
  });

  it('cracks the solid surface away as it disperses, and restores it when matter is turned off', () => {
    const runtime = matterRuntime();
    runtime.applyComposition(composition('sphere', low({ disperse: 0 })));
    runtime.updateMatter(1 / 60, 0);
    expect(runtime.mesh.visible).toBe(true);
    runtime.applyComposition(composition('sphere', low({ disperse: 0.5 })));
    runtime.updateMatter(1 / 60, 0.1);
    expect(runtime.mesh.visible).toBe(false);
    runtime.applyComposition(composition());
    expect(runtime.mesh.visible).toBe(true);
    runtime.dispose();
  });

  it('has no surface in Gas, which it appears in directly rather than easing from Solid', () => {
    const runtime = matterRuntime();
    runtime.applyComposition(composition('sphere', low({ form: 'gas' })));
    runtime.updateMatter(1 / 60, 0);
    expect(runtime.mesh.visible).toBe(false);
    runtime.dispose();
  });

  it('follows scroll progress: together entering and leaving, apart mid-pass', () => {
    const runtime = matterRuntime();
    runtime.applyComposition(composition('sphere', low({ motion: 'scroll' })));
    const settle = (progress: number) => { runtime.setMatterScroll(progress); for (let i = 0; i < 120; i++) runtime.update(1 / 60, i / 60); };
    settle(0);
    expect(runtime.matterTrigger).toBeLessThan(0.01);
    expect(runtime.mesh.visible).toBe(true);
    settle(0.5);
    expect(runtime.matterTrigger).toBeGreaterThan(0.99);
    expect(runtime.mesh.visible).toBe(false); // dispersed, so the surface has cracked away
    settle(1);
    expect(runtime.matterTrigger).toBeLessThan(0.01);
    runtime.dispose();
  });

  it('starts and stops a mounted loop when the motion preference changes', () => {
    const preference = { matches: true };
    vi.stubGlobal('matchMedia', () => preference);
    const runtime = matterRuntime();
    try {
      runtime.applyComposition(composition('sphere', low({ motion: 'loop', cursor: 'wake' })));
      const advance = (requestedMotion = false) => {
        for (let i = 0; i < 50; i++) runtime.update(0.1, i * 0.1, requestedMotion);
      };
      advance();
      expect(runtime.matterState?.disperse).toBe(0);
      preference.matches = false;
      advance();
      expect(runtime.matterState?.disperse).toBeGreaterThan(0.9);
      preference.matches = true;
      runtime.update(0.1, 5);
      expect(runtime.matterState?.disperse).toBe(0);
      // An explicit Play continues from the held time, even if the OS
      // still requests reduced motion. Subsequent ordinary ticks respect it.
      runtime.update(0.1, 5.1, true);
      expect(runtime.matterState?.disperse).toBeGreaterThan(0.9);
      runtime.update(0.1, 5.2);
      expect(runtime.matterState?.disperse).toBe(0);
    } finally {
      runtime.dispose();
      vi.unstubAllGlobals();
    }
  });

  it('drives the form itself when drive is "form": a solid melts toward the chosen form', () => {
    const runtime = matterRuntime();
    runtime.applyComposition(composition('sphere', low({ form: 'gas', motion: 'enter', drive: 'form' })));
    for (let i = 0; i < 120; i++) runtime.update(1 / 60, i / 60);
    expect(runtime.mesh.visible).toBe(true); // pointer away: still solid
    runtime.setMatterPointer({ x: 0, y: 0 });
    for (let i = 0; i < 240; i++) runtime.update(1 / 60, 2 + i / 60);
    expect(runtime.matterTrigger).toBeGreaterThan(0.95);
    expect(runtime.mesh.visible).toBe(false); // gone to gas
    runtime.setMatterPointer(null);
    for (let i = 0; i < 240; i++) runtime.update(1 / 60, 6 + i / 60);
    expect(runtime.mesh.visible).toBe(true); // and back together
    runtime.dispose();
  });

  /** The matter layer's own Form weights (private; read for these checks only). */
  const formOf = (runtime: FormaRuntime) => (runtime as unknown as {
    matter: MatterLayer;
  }).matter;

  it('measures thin strands from the geometry and clears the weight on a shape change', () => {
    const runtime = matterRuntime();
    try {
      for (const amount of [0, 0.16, 0.39, 0.48, 0.64, 0.72, 1]) {
        runtime.applyComposition(composition('spring', low({ form: 'liquid', motion: 'manual', disperse: amount })));
        runtime.update(0, 2);
        expect(formOf(runtime).uniforms.uStrandWeight.value).toBeCloseTo(1);
        expect(formOf(runtime).liquidDisperse).toBeCloseTo(amount);
        expect(runtime.matterState?.disperse).toBe(amount);
      }
      for (const [shape, weight] of [['spiral', 1], ['sphere', 0], ['spring', 1], ['torus', 0]] as const) {
        runtime.applyComposition(composition(shape, low({ form: 'liquid', motion: 'manual', disperse: 0.2 })));
        runtime.update(0, 2);
        expect(formOf(runtime).uniforms.uStrandWeight.value).toBeCloseTo(weight);
      }
    } finally {
      runtime.dispose();
    }
  });

  it('preserves the edited Gas amount and slows the spread only for narrow tubes', () => {
    const runtime = matterRuntime();
    try {
      for (const [shape, amount, spread] of [
        ['spring', 0, 0], ['spring', 0.55, 0.55 ** 3], ['spring', 1, 1], ['sphere', 0.55, 0.55 ** 2],
      ] as const) {
        runtime.applyComposition(composition(shape, low({ form: 'gas', motion: 'manual', disperse: amount })));
        runtime.update(0, 2);
        expect(runtime.matterState).toEqual({ form: 'gas', disperse: amount });
        expect(formOf(runtime).uniforms.uDisperse.value).toBeCloseTo(spread);
        expect(formOf(runtime).gasAmount).toBeCloseTo(amount);
      }
    } finally {
      runtime.dispose();
    }
  });

  it('shows a new form immediately on a held frame and preserves a paused transition', () => {
    const runtime = matterRuntime();
    try {
      runtime.applyComposition(composition('sphere', low({ form: 'liquid' })));
      runtime.update(0.1, 2);
      runtime.applyComposition(composition('sphere', low({ form: 'gas' })));
      runtime.update(0, 2);
      expect(runtime.matterState?.form).toBe('gas');
      expect(formOf(runtime).liquidAmount).toBe(0);

      runtime.applyComposition(composition('sphere', low({ form: 'liquid' })));
      runtime.update(0.1, 2.1);
      const partway = formOf(runtime).liquidAmount;
      expect(partway).toBeGreaterThan(0);
      expect(partway).toBeLessThan(1);
      runtime.update(0, 2.1);
      expect(formOf(runtime).liquidAmount).toBe(partway);
    } finally {
      runtime.dispose();
    }
  });

  it('samples a scroll edit without waiting for another frame', () => {
    const runtime = matterRuntime();
    try {
      runtime.applyComposition(composition('sphere', low({ motion: 'scroll' })));
      runtime.setMatterScroll(0.5, true);
      runtime.update(0, 2);
      expect(runtime.matterState?.disperse).toBe(1);
      runtime.setMatterScroll(1, true);
      runtime.update(0, 2);
      expect(runtime.matterState?.disperse).toBe(0);
    } finally {
      runtime.dispose();
    }
  });

  it('goes from Solid to Gas and back without passing through Liquid', () => {
    const runtime = matterRuntime();
    runtime.applyComposition(composition('sphere', low({ form: 'solid' })));
    runtime.updateMatter(1 / 60, 0);
    let peak = 0;
    let gasMid = false;
    runtime.applyComposition(composition('sphere', low({ form: 'gas' })));
    for (let i = 0; i < 180; i++) {
      runtime.updateMatter(1 / 60, i / 60);
      peak = Math.max(peak, formOf(runtime).liquidAmount);
      const [solid, , gas] = formOf(runtime).uniforms.uForm.value.toArray();
      if (solid > 0.2 && gas > 0.2) gasMid = true; // a real crossfade, not a jump
    }
    expect(peak).toBe(0);
    expect(gasMid).toBe(true);
    expect(runtime.matterState?.form).toBe('gas');
    expect(formOf(runtime).uniforms.uForm.value.toArray()).toEqual([0, 0, 1, 1]);
    runtime.applyComposition(composition('sphere', low({ form: 'solid' })));
    for (let i = 0; i < 180; i++) {
      runtime.updateMatter(1 / 60, 3 + i / 60);
      peak = Math.max(peak, formOf(runtime).liquidAmount);
    }
    expect(peak).toBe(0);
    expect(runtime.matterState?.form).toBe('solid');
    runtime.dispose();
  });

  it('never turns Liquid on when a trigger drives Solid toward Gas', () => {
    const runtime = matterRuntime();
    runtime.applyComposition(composition('sphere', low({ form: 'gas', motion: 'enter', drive: 'form' })));
    runtime.setMatterPointer({ x: 0, y: 0 });
    let peak = 0;
    for (let i = 0; i < 240; i++) {
      runtime.update(1 / 60, i / 60);
      peak = Math.max(peak, formOf(runtime).liquidAmount);
    }
    expect(runtime.matterTrigger).toBeGreaterThan(0.95);
    expect(peak).toBe(0);
    runtime.dispose();
  });

  it('still melts into Liquid when Liquid is the chosen Form', () => {
    const runtime = matterRuntime();
    runtime.applyComposition(composition('sphere', low({ form: 'solid' })));
    runtime.updateMatter(1 / 60, 0);
    runtime.applyComposition(composition('sphere', low({ form: 'liquid' })));
    for (let i = 0; i < 180; i++) runtime.updateMatter(1 / 60, i / 60);
    expect(formOf(runtime).liquidAmount).toBe(1);
    expect(formOf(runtime).uniforms.uForm.value.toArray()).toEqual([0, 1, 0, 1]);
    expect(runtime.matterState?.form).toBe('liquid');
    runtime.dispose();
  });

  it('keeps older files valid and rejects an unknown trigger or drive', () => {
    expect(parseMatterSettings({ motion: 'hover' }).drive).toBe('disperse');
    expect(() => parseMatterSettings({ motion: 'shake' })).toThrow();
    expect(() => parseMatterSettings({ drive: 'colour' })).toThrow();
  });

  it('removes its particles from the scene on dispose', () => {
    const runtime = matterRuntime();
    runtime.applyComposition(composition('sphere', low()));
    runtime.updateMatter(1 / 60, 0);
    runtime.dispose();
    expect(runtime.scene.children.some((o) => o instanceof THREE.Points)).toBe(false);
  });

  it('leaves the central opening of the orbit rings empty, even with a matte finish', () => {
    const runtime = matterRuntime();
    runtime.applyComposition(composition('orbit-rings', low()));
    runtime.updateMatter(1 / 60, 0);
    const pos = runtime.getMatterGeometry().getAttribute('position');
    const point = new THREE.Vector3();
    let nearest = Infinity;
    for (let i = 0; i < pos.count; i++) nearest = Math.min(nearest, point.fromBufferAttribute(pos, i).length());
    // The smallest ring's inner radius is 0.381, the outermost ring's radius is 2.41.
    expect(nearest).toBeGreaterThan(0.15);
    runtime.dispose();
  });

  const shapeIds = shapeRegistry.list().map((d) => d.id);
  it.each(shapeIds)('%s: particles are finite and stay inside the shape', (shapeId) => {
    const runtime = matterRuntime();
    runtime.applyComposition(composition(shapeId, low()));
    runtime.updateMatter(1 / 60, 0);
    const g = runtime.getMatterGeometry();
    const pos = g.getAttribute('position');
    expect(pos.count).toBeGreaterThan(0);
    // Unit space: the shape's bounding sphere has radius 1, so nothing may sit outside it.
    const box = new THREE.Box3();
    const geometry = runtime.mesh.geometry;
    geometry.computeBoundingBox(); geometry.computeBoundingSphere();
    const { center, radius } = geometry.boundingSphere!;
    box.copy(geometry.boundingBox!).translate(center.clone().negate());
    box.min.divideScalar(radius); box.max.divideScalar(radius);
    box.expandByScalar(1e-3);
    const p = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      expect(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)).toBe(true);
      // The inside fill must not poke out through the back of flat and thin shapes.
      if (!box.containsPoint(p)) throw new Error(`${shapeId}: particle ${i} outside the shape's bounds at ${p.toArray()}`);
    }
    runtime.dispose();
  }, 30_000);
});

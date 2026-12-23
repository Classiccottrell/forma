import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { FormaRuntime, shapeRegistry } from '../src/index.js';
import { composition } from '../src/content/presets.js';
import { ensureHarnessContentRegistered } from './testUtils.js';

function runtime(presence: boolean): FormaRuntime {
  ensureHarnessContentRegistered();
  const scene = new THREE.Scene();
  const r = new FormaRuntime({ scene, camera: new THREE.PerspectiveCamera(), renderer: {} as THREE.WebGLRenderer, presence });
  r.applyComposition({
    shapeId: 'sphere', shapeParams: { ...shapeRegistry.require('sphere').defaultParameters },
    materialId: 'matte', materialParams: { color: '#7f78ff', roughness: 0.9 },
    environmentId: 'studio', environmentParams: {}, effectIds: [], effectParams: {},
  });
  return r;
}
const step = (r: FormaRuntime, dt: number) => (r as unknown as { updatePresence(dt: number): void }).updatePresence(dt);

describe('FormaRuntime presence', () => {
  const optics = (shapeId: string) => composition({ shapeId, materialId: 'optics', environmentId: 'midnight' });

  it('rocks Optics on the presence clock, resets on exit and holds still for export', () => {
    const r = runtime(true);
    const wave = optics('wave-frames');
    r.applyComposition(wave);
    step(r, 1);
    const pose = r.mesh.rotation.clone();
    expect(pose.x).toBeCloseTo(0.092 * Math.sin(0.41));
    expect(pose.y).toBeCloseTo(-0.235 * Math.sin(0.38));
    expect(pose.z).toBeCloseTo(0.18 * Math.sin(0.26));
    step(r, 0);
    expect(r.mesh.rotation.equals(pose)).toBe(true);
    r.scene.userData.formaAtRest(() => expect(r.mesh.quaternion.w).toBe(1));
    expect(r.mesh.rotation.equals(pose)).toBe(true);
    r.applyComposition(optics('iris-stack'));
    expect(r.mesh.quaternion.w).toBe(1);
    step(r, 1);
    expect(r.mesh.rotation.equals(pose)).toBe(true);
    for (const next of [
      optics('sphere'),
      composition({ shapeId: wave.shapeId, materialId: 'matte', environmentId: 'studio' }),
      composition({ shapeId: wave.shapeId, materialId: 'optics', environmentId: 'studio', matter: {} }),
    ]) {
      r.applyComposition(wave);
      step(r, 1);
      r.applyComposition(next);
      expect(r.mesh.quaternion.w).toBe(1);
      step(r, 1);
      expect(r.mesh.quaternion.w).toBe(1);
    }
    r.dispose();
  });

  it('keeps Optics still under reduced motion', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    try {
      const r = runtime(true);
      r.applyComposition(optics('orbit-rings'));
      step(r, 1);
      expect(r.mesh.quaternion.w).toBe(1);
      r.dispose();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('is inert unless asked for', () => {
    const r = runtime(false);
    const rest = r.mesh.scale.x;
    step(r, 0.1);
    r.setMatterPointer({ x: 1, y: 1 });
    step(r, 0.5);
    expect(r.mesh.scale.x).toBe(rest);
    expect(r.mesh.rotation.y).toBe(0);
    expect((r.mesh.parent as THREE.Scene).userData.formaAtRest).toBeUndefined();
  });

  it('eases in, tilts toward the pointer, and renders at rest on demand', () => {
    const r = runtime(true);
    const rest = r.mesh.scale.x;
    step(r, 0.05);
    expect(r.mesh.scale.x).toBeLessThan(rest);
    r.setMatterPointer({ x: 1, y: 0 });
    step(r, 0.2);
    expect(r.mesh.rotation.y).toBeGreaterThan(0);

    const scene = r.mesh.parent as THREE.Scene;
    const during = (scene.userData.formaAtRest as <T>(fn: () => T) => T)(() => ({ s: r.mesh.scale.x, ry: r.mesh.rotation.y }));
    expect(during.s).toBeCloseTo(rest);
    expect(during.ry).toBe(0);
    expect(r.mesh.rotation.y).toBeGreaterThan(0); // motion restored afterwards

    for (let i = 0; i < 40; i += 1) step(r, 0.05);
    expect(r.mesh.scale.x).toBeCloseTo(rest);
  });
});

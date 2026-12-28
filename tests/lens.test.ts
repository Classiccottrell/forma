import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { LENS_PRESETS, fovForLens, lensForFov, computeFraming, applyFraming } from '../src/index.js';
import { CAMERA_FAR } from '../src/scene/framing.js';

describe('lens presets', () => {
  it('converts focal length to a vertical angle on a 24 mm frame height, and back', () => {
    expect(fovForLens(50)).toBeCloseTo(26.99, 2);
    expect(fovForLens(85)).toBeCloseTo(16.07, 2);
    expect(fovForLens(135)).toBeCloseTo(10.16, 2);
    for (const mm of [14, 24, 35, 50, 85, 135, 200]) expect(lensForFov(fovForLens(mm))).toBeCloseTo(mm, 6);
    expect(lensForFov(50)).toBeCloseTo(25.73, 2); // today's default 50° is about a 26 mm lens
  });

  it('keeps the object the same height on screen at every preset lens, within 3%', () => {
    const [w, h] = [1200, 800];
    const heights = [...LENS_PRESETS, 14, 200].map((mm) => {
      const camera = new THREE.PerspectiveCamera(fovForLens(mm), w / h, 0.1, CAMERA_FAR);
      camera.position.set(0, 0, 1);
      applyFraming(camera, new THREE.Vector3(), w, h, computeFraming(camera.fov, w, h));
      camera.updateMatrixWorld();
      // Silhouette of the framed sphere (radius 1.2): the tangent from the camera.
      const d = camera.position.length();
      const edge = new THREE.Vector3(0, 1.2 * Math.sqrt(1 - (1.2 / d) ** 2), (1.2 * 1.2) / d).project(camera);
      return { mm, px: (edge.y * h) / 2, far: d + 1.2 < camera.far };
    });
    const ref = heights.find((x) => x.mm === 50)!.px;
    for (const { mm, px, far } of heights) {
      if ((LENS_PRESETS as readonly number[]).includes(mm)) expect(Math.abs(px / ref - 1)).toBeLessThan(0.03);
      expect(far).toBe(true); // nothing clipped by the far plane, up to 200 mm
    }
    // The furthest out the controls go: the longest lens with Wide fill, on a phone.
    expect(computeFraming(fovForLens(200), 390, 844, { fill: 0.25 }).distance + 1.2).toBeLessThan(CAMERA_FAR);
  });
});

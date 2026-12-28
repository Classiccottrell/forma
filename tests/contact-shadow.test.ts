import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { ContactShadow, applyFraming, computeFraming, fovForLens } from '../src/index.js';

/** Draws the floor shadow once, from a framed 135 mm camera at this tilt. */
function draw(shadow: ContactShadow, tilt: number) {
  const plane = shadow.plane as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  const camera = new THREE.PerspectiveCamera(fovForLens(135), 1.5);
  camera.position.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - tilt), 0);
  applyFraming(camera, new THREE.Vector3(), 1200, 800, computeFraming(camera.fov, 1200, 800));
  plane.onBeforeRender({} as THREE.WebGLRenderer, new THREE.Scene(), camera, plane.geometry, plane.material, null as never);
  return { opacity: plane.material.opacity, side: plane.material.side, underFloor: camera.position.y < plane.position.y };
}

describe('floor shadow', () => {
  const shadow = new ContactShadow(new THREE.Scene());
  shadow.placeUnder(new THREE.Mesh(new THREE.SphereGeometry(1.2)));

  it('is as dark from Low on a long lens, just under the floor, as from above', () => {
    const above = draw(shadow, 14);
    const low = draw(shadow, -6);
    expect([above.underFloor, low.underFloor]).toEqual([false, true]);
    expect(low.side).toBe(THREE.DoubleSide);
    expect(above.opacity).toBeCloseTo(0.9);
    expect(low.opacity).toBe(above.opacity);
  });

  it('is gone from well under the floor, where it would cover the object', () => {
    expect(draw(shadow, -45).opacity).toBe(0);
    expect(draw(shadow, -25).opacity).toBe(0);
    const { opacity } = draw(shadow, -13); // part-way through the fade
    expect(opacity > 0.1 && opacity < 0.8).toBe(true);
  });

  it('still follows strength and fade, capped at 1', () => {
    shadow.set({ enabled: true, strength: 0.2, softness: 0.5 });
    expect(draw(shadow, -6).opacity).toBeCloseTo(0.4);
    shadow.set({ enabled: true, strength: 1, softness: 0.5 });
    expect(draw(shadow, -6).opacity).toBe(1);
    shadow.setFade(0.25);
    expect(draw(shadow, -6).opacity).toBe(0.5);
  });
});

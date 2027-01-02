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

describe('liquid contact', () => {
  function setup() {
    const scene = new THREE.Scene();
    const shadow = new ContactShadow(scene);
    const pool = scene.children.find(o => o instanceof THREE.Mesh && o.material.uniforms?.contact) as THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
    function strengthAt(y: number) {
      const camera = new THREE.PerspectiveCamera();
      camera.position.set(0, y, 6);
      pool.onBeforeRender({} as THREE.WebGLRenderer, scene, camera, pool.geometry, pool.material, null as never);
      return pool.material.uniforms.strength!.value as number;
    }
    return { pool, shadow, strengthAt };
  }

  it('takes the colour out of dark floor contact without losing the shadow', () => {
    const { pool, shadow, strengthAt } = setup();
    const light = () => pool.material.uniforms.floorLight!.value as number;
    const tint = new THREE.Color(0xff8899);
    shadow.setLiquid(1, 0.84, -1.32);
    shadow.setTint(tint, 0.8);
    expect(light()).toBe(1);
    const strength = strengthAt(3);
    expect(strength).toBeGreaterThan(0);
    shadow.setTint(tint, 0.01);
    expect(light()).toBe(0);
    expect(strengthAt(3)).toBe(strength);
    shadow.setTint(tint, 0.2);
    expect(light()).toBeGreaterThan(0);
    expect(light()).toBeLessThan(1);
    shadow.setTint(tint, 0.8);
    expect(light()).toBe(1);
    shadow.dispose();
  });

  it('keeps a penumbra outside the spreading fluid, including after the solid disappears', () => {
    const { pool, shadow, strengthAt } = setup();
    shadow.setFade(0);
    shadow.setLiquid(1, 0.1, -1.32);
    expect(pool.material.uniforms.contact!.value).toBe(0);
    const original = pool.scale.clone();
    shadow.setLiquid(1, 1, -1.32);
    expect(pool.scale.x / original.x).toBeCloseTo(1.65);
    expect(pool.scale.y / original.y).toBeCloseTo(1.45);
    expect(pool.scale.x * 0.6).toBeCloseTo(1.98);
    expect(pool.scale.y * 0.6).toBeCloseTo(1.74);
    expect(pool.material.uniforms.contact!.value).toBe(1);
    expect(pool.position.y).toBeCloseTo(-1.335);
    expect(pool.visible).toBe(true);
    expect(strengthAt(2)).toBeGreaterThan(0);
    expect(strengthAt(-7)).toBe(0);
    shadow.dispose();
    expect(pool.parent).toBeNull();
  });

  it('tracks the eased particle footprint between the standing and pooled poses', () => {
    const { pool, shadow } = setup();
    shadow.setLiquid(1, 0, -1.32);
    const original = pool.scale.clone();
    // At 25% the vertex shader passes 0.15625 into liquidAt. It has
    // not crossed the 0.18 spread threshold yet.
    shadow.setLiquid(1, 0.25, -1.32);
    expect(pool.scale.toArray()).toEqual(original.toArray());
    shadow.setLiquid(1, 0.75, -1.32);
    const progress = (0.84375 - 0.18) / 0.82;
    const spread = progress * progress * (3 - 2 * progress);
    expect(pool.scale.x / original.x).toBeCloseTo(1 + spread * 0.65, 6);
    expect(pool.scale.y / original.y).toBeCloseTo(1 + spread * 0.45, 6);
    shadow.dispose();
  });

  it('matches the shallow depth of an upright torus as it melts', () => {
    const { pool, shadow } = setup();
    const torus = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.3));
    shadow.placeUnder(torus);
    shadow.setLiquid(1, 1, -1.32);
    expect(pool.scale.x).toBeGreaterThan(3);
    expect(pool.scale.y).toBeLessThan(pool.scale.x * 0.4);
    shadow.dispose();
    torus.geometry.dispose();
    torus.material.dispose();
  });

  it('follows opacity, strength and softness and disappears with the floor switch or the liquid', () => {
    const { pool, shadow, strengthAt } = setup();
    shadow.set({ enabled: true, softness: 0.14, strength: 0.4 });
    shadow.setLiquidTransmission(0.95);
    shadow.setLiquid(1, 0.72, -1);
    expect(pool.material.uniforms.transmission!.value).toBeCloseTo(0.95);
    expect(pool.material.uniforms.softness!.value).toBeCloseTo(0.14);
    const strength = strengthAt(3);
    shadow.setLiquidTransmission(0);
    shadow.setLiquid(0.5, 0.72, -1);
    expect(pool.material.uniforms.transmission!.value).toBe(0);
    expect(strengthAt(3)).toBeCloseTo(strength / 2);
    shadow.setLiquid(0, 0.72, -1);
    expect(pool.visible).toBe(false);
    shadow.set({ enabled: false, softness: 0.14, strength: 0.4 });
    shadow.setLiquid(1, 0.72, -1);
    expect(pool.visible).toBe(false);
    shadow.dispose();
  });
});

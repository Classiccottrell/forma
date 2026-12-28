import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { applyFraming, computeFraming, fovForLens } from '../src/index.js';
import { AtmosphereLayer } from '../src/scene/AtmosphereLayer.js';
import { CAMERA_FAR } from '../src/scene/framing.js';

/** The dust as one draw from a framed camera sees it: where each speck lands on screen,
 * its size there, and how far beyond the object it is. */
function drawDust(fov: number, direction: THREE.Vector3) {
  const [w, h] = [1200, 800];
  const scene = new THREE.Scene();
  const layer = new AtmosphereLayer(scene);
  layer.apply({ haze: 0, dust: 1 });
  const camera = new THREE.PerspectiveCamera(fov, w / h, 0.1, CAMERA_FAR);
  layer.update(40, {} as THREE.WebGLRenderer, camera, 0); // turned a little, as after 40 s
  camera.position.copy(direction);
  applyFraming(camera, new THREE.Vector3(), w, h, computeFraming(fov, w, h));
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  scene.updateMatrixWorld();
  const dust = scene.children.find((o) => (o as THREE.Points).material instanceof THREE.PointsMaterial) as THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  dust.onBeforeRender({} as THREE.WebGLRenderer, scene, camera, dust.geometry, dust.material, null as never);
  const view = new THREE.Matrix4().multiplyMatrices(camera.matrixWorldInverse, dust.matrixWorld);
  const position = dust.geometry.getAttribute('position');
  return Array.from({ length: position.count }, (_, i) => {
    const p = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(view);
    const depth = -p.z;
    const { x, y } = p.applyMatrix4(camera.projectionMatrix);
    return { x, y, depth, size: dust.material.size / depth, beyond: depth - camera.position.length() };
  });
}

describe('dust', () => {
  it('fills the view at a longer lens exactly as it does at the default one', () => {
    for (const [x, y, z] of [[0, 0, 1], [1, 0.25, 1], [-2, -1, 0.5], [0.1, 3, 0.4]]) {
      const direction = new THREE.Vector3(x, y, z);
      const usual = drawDust(50, direction);
      const seen = usual.flatMap((p, i) => (p.depth > 0.1 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1 ? [i] : []));
      expect(seen.length).toBeGreaterThan(200);
      for (const mm of [35, 85, 135, 200]) {
        const long = drawDust(fovForLens(mm), direction);
        for (const i of seen) {
          const [a, b] = [usual[i]!, long[i]!];
          expect(Math.abs(b.x - a.x)).toBeLessThan(1e-6);
          expect(Math.abs(b.y - a.y)).toBeLessThan(1e-6);
          expect(Math.abs(b.size / a.size - 1)).toBeLessThan(1e-6);
          expect(Math.sign(b.beyond)).toBe(Math.sign(a.beyond));
          expect(b.depth).toBeLessThan(CAMERA_FAR);
        }
      }
    }
  });
});

import { afterEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import * as scenes from '../src/scene/createFormaScene.js';
import { embedForma } from '../src/runtime/embedPlayer.js';
import { composition } from '../src/content/presets.js';
import { ensureHarnessContentRegistered } from './testUtils.js';

ensureHarnessContentRegistered();

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('pauses and resumes Optics on the embed clock and releases a captured drag on context loss', () => {
  const host = document.createElement('div');
  const camera = new THREE.PerspectiveCamera();
  camera.position.z = 5;
  const canvas = document.createElement('canvas');
  const release = vi.fn();
  Object.assign(canvas, { setPointerCapture: vi.fn(), hasPointerCapture: () => true, releasePointerCapture: release });
  host.appendChild(canvas);
  const mount = vi.spyOn(scenes, 'createFormaScene').mockReturnValue({
    scene: new THREE.Scene(), camera, renderer: { domElement: canvas },
    render: vi.fn(), reframe: vi.fn(), dispose: vi.fn(),
  } as unknown as scenes.FormaScene);
  let next: FrameRequestCallback | undefined;
  vi.stubGlobal('IntersectionObserver', undefined);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { next = callback; return 1; });
  vi.stubGlobal('cancelAnimationFrame', () => { next = undefined; });
  const wave = composition({ shapeId: 'wave-frames', materialId: 'optics', environmentId: 'midnight' });
  const embed = embedForma(host, wave, { current: false });
  next!(performance.now() + 50);
  const pose = embed.runtime!.mesh.rotation.z;
  expect(pose).toBeGreaterThan(0);
  embed.pause();
  expect(next).toBeUndefined();
  embed.resume();
  next!(performance.now() + 50);
  expect(embed.runtime!.mesh.rotation.z).toBeGreaterThan(pose);
  const pointer = { bubbles: true, pointerId: 1, isPrimary: true, button: 0 };
  canvas.dispatchEvent(new PointerEvent('pointerdown', pointer));
  canvas.dispatchEvent(new PointerEvent('pointermove', { ...pointer, clientX: 1, clientY: 50 }));
  expect(camera.position.x).not.toBe(0);
  expect(camera.position.y / camera.position.length()).toBeCloseTo(Math.sin(THREE.MathUtils.degToRad(80)));
  mount.mock.calls[0][0].onContextLost!();
  expect(release).toHaveBeenCalledWith(1);
  expect(next).toBeUndefined();
  embed.dispose();
});

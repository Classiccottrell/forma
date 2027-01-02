import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { FormaRuntime, shapeRegistry, materialRegistry, environmentRegistry, type Composition } from '../src/index.js';
import { makeHeadlessRuntime } from './testUtils.js';

// Compositions exported before environments had parameters carry
// `environmentParams: {}`, and deserializeComposition deliberately accepts that
// ("environment controls use definition defaults for any omitted value"). The
// runtime has to honour it on both paths: creating an environment, and the hot
// update() that runs when the environment id is unchanged.
describe('environment params: omitted values fall back to definition defaults', () => {
  const composition = (environmentParams: Record<string, unknown>): Composition =>
    ({
      shapeId: 'sphere',
      shapeParams: { ...shapeRegistry.require('sphere').defaultParameters },
      materialId: 'matte',
      materialParams: { ...materialRegistry.require('matte').defaultParameters },
      environmentId: 'studio',
      environmentParams,
      effectIds: [],
      effectParams: {},
    }) as Composition;

  const lights = (scene: THREE.Scene): THREE.Light[] => {
    const found: THREE.Light[] = [];
    scene.traverse((o) => {
      if (o instanceof THREE.Light) found.push(o);
    });
    return found;
  };

  it('an older composition applied over the same environment keeps every light finite', () => {
    const runtime = makeHeadlessRuntime();
    runtime.applyComposition(composition({ ...environmentRegistry.require('studio').defaultParameters }));
    // Same environment id, so this takes the hot update() path, not create().
    runtime.applyComposition(composition({}));
    const found = lights(runtime.scene);
    expect(found.length).toBeGreaterThan(0);
    // Regression: update() multiplied every base intensity by an undefined
    // `lightIntensity`, and a scene lit by NaN renders nothing at all.
    expect(found.every((light) => Number.isFinite(light.intensity))).toBe(true);
    runtime.dispose();
  });

  it('an environment created from empty params places its lights at finite positions', () => {
    const runtime = makeHeadlessRuntime();
    runtime.applyComposition(composition({}));
    const found = lights(runtime.scene);
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((light) => light.position.toArray().every(Number.isFinite))).toBe(true);
    runtime.dispose();
  });
});

describe('environment lighting reflects the composition', () => {
  const composition = (environmentId: string, overrides: Record<string, unknown> = {}): Composition =>
    ({
      shapeId: 'sphere',
      shapeParams: { ...shapeRegistry.require('sphere').defaultParameters },
      materialId: 'matte',
      materialParams: { ...materialRegistry.require('matte').defaultParameters },
      environmentId,
      environmentParams: { ...environmentRegistry.require(environmentId).defaultParameters, ...overrides },
      effectIds: [],
      effectParams: {},
    }) as Composition;

  const lights = (scene: THREE.Scene): THREE.Light[] => {
    const found: THREE.Light[] = [];
    scene.traverse((o) => { if (o instanceof THREE.Light) found.push(o); });
    return found;
  };

  it('queues both dark floors for upload and releases each when the environment changes', () => {
    const runtime = makeHeadlessRuntime();
    const disposed = vi.fn();
    for (const id of ['midnight', 'courtyard']) {
      runtime.applyComposition(composition(id));
      const floor = runtime.scene.background as THREE.DataTexture;
      expect(floor).toBeInstanceOf(THREE.DataTexture);
      expect(floor.version).toBeGreaterThan(0);
      floor.addEventListener('dispose', disposed);
    }
    runtime.applyComposition(composition('studio'));
    expect(disposed).toHaveBeenCalledTimes(2);
    runtime.dispose();
  });

  it('removes the previous lighting rig, including its directional lamp, on every switch', () => {
    const runtime = makeHeadlessRuntime();
    for (const def of environmentRegistry.list()) {
      runtime.applyComposition(composition(def.id, { lightingMode: 'directional' }));
      const previous = lights(runtime.scene);
      expect(previous.some(light => light.visible && light instanceof THREE.DirectionalLight)).toBe(true);
      runtime.applyComposition(composition(def.id === 'studio' ? 'midnight' : 'studio'));
      expect(previous.filter(light => light.parent !== null), def.id).toHaveLength(0);
    }
    const last = lights(runtime.scene);
    runtime.dispose();
    expect(last.every(light => light.parent === null)).toBe(true);
  });

  it('places the light at the rendered contact point and returns the render hook on disposal', () => {
    const runtime = makeHeadlessRuntime();
    const { scene, renderer } = runtime;
    const before = vi.fn();
    scene.onBeforeRender = before;
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
    camera.position.set(0, 1, 7);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const draw = () => scene.onBeforeRender(renderer, scene, camera, runtime.mesh.geometry,
      runtime.mesh.material as THREE.Material, new THREE.Group());
    runtime.applyComposition(composition('midnight'));
    const texture = scene.background as THREE.DataTexture;
    draw();
    const first = texture.offset.clone();
    // The PNG crop differs from the preview. No runtime update between renders.
    camera.setViewOffset(400, 300, 100, -50, 400, 300);
    draw();
    expect(texture.offset.x - first.x).toBeCloseTo(0.125);
    expect(texture.offset.y - first.y).toBeCloseTo(1 / 12);
    camera.clearViewOffset();
    draw();
    expect(texture.offset).toEqual(first);
    expect(before).toHaveBeenCalledTimes(3);
    runtime.applyComposition(composition('studio'));
    expect(scene.onBeforeRender).toBe(before);
    runtime.applyComposition(composition('courtyard'));
    const other = vi.fn();
    scene.onBeforeRender = other;
    runtime.dispose();
    expect(scene.onBeforeRender).toBe(other);
  });

  it('applies saved light intensity and colour on the first render, not only after a later edit', () => {
    const runtime = makeHeadlessRuntime();
    runtime.applyComposition(composition('studio', { lightIntensity: 0, lightColor: '#ff0000' }));
    const found = lights(runtime.scene);
    expect(found.every((light) => light.intensity === 0)).toBe(true);
    expect(found.every((light) => light.color.g === 0 && light.color.b === 0)).toBe(true);
    runtime.dispose();
  });

  it('keeps a themed environment\'s coloured lights under the default white tint', () => {
    const runtime = makeHeadlessRuntime();
    runtime.applyComposition(composition('neon-room'));
    const before = lights(runtime.scene).map((light) => light.color.getHex());
    // A hot edit used to set every light's colour to `lightColor` outright.
    runtime.applyComposition(composition('neon-room', { lightIntensity: 1.5 }));
    expect(lights(runtime.scene).map((light) => light.color.getHex())).toEqual(before);
    expect(before.some((hex) => hex !== 0xffffff)).toBe(true);
    runtime.dispose();
  });

  it('leaves Aurora\'s violet rim light alone; only the added lamp follows the placement pad', () => {
    const runtime = makeHeadlessRuntime();
    runtime.applyComposition(composition('aurora-atmosphere'));
    const rim = lights(runtime.scene).find((light) => light.color.getHex() === 0x8b7dff)!;
    const rimPosition = rim.position.clone();
    runtime.applyComposition(composition('aurora-atmosphere', { lightX: -1, lightY: 1 }));
    expect(rim.visible).toBe(true);
    expect(rim.position.equals(rimPosition)).toBe(true);
    runtime.dispose();
  });

  it('a finished HDR load uses the strength set while it was loading', () => {
    let finishLoad!: (texture: THREE.Texture) => void;
    const loader = { load: (_url: string, onLoad: (texture: THREE.Texture) => void) => { finishLoad = onLoad; } } as never;
    const fromEquirectangular = vi.spyOn(THREE.PMREMGenerator.prototype, 'fromEquirectangular')
      .mockReturnValue({ texture: new THREE.Texture(), dispose() {} } as never);
    const cubeFromHdr = vi.spyOn(THREE.WebGLCubeRenderTarget.prototype, 'fromEquirectangularTexture').mockReturnThis();
    const pmremDispose = vi.spyOn(THREE.PMREMGenerator.prototype, 'dispose').mockImplementation(() => {});
    const onAssetReady = vi.fn();
    const runtime = new FormaRuntime({
      scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), renderer: {} as THREE.WebGLRenderer,
      environmentBaseUrl: 'https://assets.test/', environmentLoader: loader, onAssetReady,
    });
    runtime.applyComposition(composition('softbox', { environmentStrength: 1 }));
    runtime.applyComposition(composition('softbox', { environmentStrength: 0.25 }));
    finishLoad(new THREE.Texture());
    expect(cubeFromHdr).toHaveBeenCalledTimes(1);
    expect(runtime.scene.environmentIntensity).toBe(0.25);
    expect(onAssetReady).toHaveBeenCalledTimes(1);

    // A late lighting file cannot change a different environment or
    // repaint a disposed editor.
    runtime.applyComposition(composition('studio'));
    runtime.applyComposition(composition('softbox'));
    runtime.applyComposition(composition('studio'));
    finishLoad(new THREE.Texture());
    expect(onAssetReady).toHaveBeenCalledTimes(1);
    runtime.applyComposition(composition('softbox'));
    runtime.dispose();
    finishLoad(new THREE.Texture());
    expect(onAssetReady).toHaveBeenCalledTimes(1);
    expect(cubeFromHdr).toHaveBeenCalledTimes(1);
    cubeFromHdr.mockRestore();
    fromEquirectangular.mockRestore();
    pmremDispose.mockRestore();
  });
});

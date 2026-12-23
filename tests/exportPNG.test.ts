import * as THREE from 'three';
import type { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { describe, expect, it } from 'vitest';
import { exportPNG } from '../src/export/exportPNG.js';

function makeTarget() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 2);
  camera.position.set(1, 2, 4);
  const originalBackground = new THREE.Color(0x334455);
  scene.background = originalBackground;
  let pixelRatio = 2;
  let clearAlpha = 1;
  let onEncode: (value: Blob | null) => void = () => {};
  const encodedSizes: Array<[number, number]> = [];
  const renderer = {
    domElement: {
      width: 200,
      height: 100,
      toBlob(callback: (value: Blob | null) => void) {
        encodedSizes.push([this.width, this.height]);
        onEncode = callback;
      },
    },
    getPixelRatio: () => pixelRatio,
    getClearAlpha: () => clearAlpha,
    setClearAlpha: (value: number) => { clearAlpha = value; },
    getSize: (size: THREE.Vector2) => size.set(100, 50),
    setPixelRatio: (value: number) => { pixelRatio = value; },
    setSize: (width: number, height: number) => {
      renderer.domElement.width = width * pixelRatio;
      renderer.domElement.height = height * pixelRatio;
    },
    render: () => undefined,
  } as unknown as THREE.WebGLRenderer;
  const sizes: Array<[number, number]> = [];
  const ratios: number[] = [];
  const composer = {
    setSize: (width: number, height: number) => sizes.push([width, height]),
    setPixelRatio: (ratio: number) => ratios.push(ratio),
    render: () => undefined,
  } as unknown as EffectComposer;
  return {
    target: { renderer, scene, camera, composer }, originalBackground, sizes,
    camera, encodedSizes, ratios, finish: (value: Blob | null) => onEncode(value),
  };
}

describe('exportPNG state restoration', () => {
  it.each([true, false])('sets the clear alpha before the composer renders (transparent %s)', async (transparentBackground) => {
    const { target, finish } = makeTarget();
    let during: number | undefined;
    target.composer.render = () => { during = target.renderer.getClearAlpha(); };
    const pending = exportPNG(target, { transparentBackground });
    expect(during).toBe(transparentBackground ? 0 : 1);
    expect(target.renderer.getClearAlpha()).toBe(1);
    finish(new Blob(['png']));
    await pending;
  });

  it('captures exact image pixels and restores the live state before encoding completes', async () => {
    const { target, originalBackground, sizes, camera, encodedSizes, ratios, finish } = makeTarget();
    const originalPosition = camera.position.clone();
    const originalAspect = camera.aspect;

    const pending = exportPNG(target, { width: 320, height: 240 });

    expect(encodedSizes).toEqual([[320, 240]]);
    expect(target.renderer.domElement.width).toBe(200);
    expect(target.renderer.domElement.height).toBe(100);
    expect(target.renderer.getPixelRatio()).toBe(2);
    expect(sizes).toEqual([[320, 240], [100, 50]]);
    expect(ratios).toEqual([1, 2]);
    expect(camera.position.equals(originalPosition)).toBe(true);
    expect(camera.aspect).toBe(originalAspect);
    expect(target.scene.background).toBe(originalBackground);
    const blob = new Blob(['png']);
    finish(blob);
    expect(await pending).toBe(blob);
  });

  it('restores state when canvas encoding fails', async () => {
    const { target, originalBackground, sizes, camera, finish } = makeTarget();
    const originalAspect = camera.aspect;

    const pending = exportPNG(target, { width: 320, height: 240 });
    finish(null);
    await expect(pending).rejects.toThrow('toBlob returned null');

    expect(target.renderer.domElement.width).toBe(200);
    expect(target.renderer.domElement.height).toBe(100);
    expect(sizes).toEqual([[320, 240], [100, 50]]);
    expect(camera.aspect).toBe(originalAspect);
    expect(target.scene.background).toBe(originalBackground);
  });
});

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { FormaRuntime, materialRegistry, MATTER_DEFAULTS } from '../src/index.js';
import { composition } from '../src/content/presets.js';
import { MatterLayer } from '../src/runtime/MatterLayer.js';
import { ensureHarnessContentRegistered, makeHeadlessRuntime } from './testUtils.js';

ensureHarnessContentRegistered();

function compile(material: THREE.Material) {
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} } as THREE.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  return shader;
}

describe('Optics finish', () => {
  it('preserves a custom material’s dynamic shader key when Matter wraps its hook', () => {
    const layer = new MatterLayer(new THREE.Scene(), new THREE.PerspectiveCamera(), {} as THREE.WebGLRenderer);
    const material = new THREE.MeshStandardMaterial({ name: 'first' });
    material.customProgramCacheKey = function () { return this.name; };
    layer.patchMaterial(material);
    expect(material.customProgramCacheKey()).toBe('first|forma-matter');
    material.name = 'second';
    expect(material.customProgramCacheKey()).toBe('second|forma-matter');
    material.dispose();
    layer.dispose();
  });

  it('uses the antialiased canvas only for the unfiltered finish and restores the output pass', () => {
    const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera();
    const output = new OutputPass();
    const post = { enabled: false };
    const composer = { passes: [new RenderPass(scene, camera), post, output] };
    const runtime = new FormaRuntime({ scene, camera, renderer: {} as THREE.WebGLRenderer, composer: composer as never });
    const optics = composition({ shapeId: 'wave-frames', materialId: 'optics', environmentId: 'midnight' });
    runtime.applyComposition(optics);
    expect(output.enabled).toBe(false);
    expect((runtime.mesh.material as THREE.Material).toneMapped).toBe(false);
    runtime.applyComposition({ ...optics, matter: MATTER_DEFAULTS });
    expect(output.enabled).toBe(true);
    post.enabled = true;
    runtime.applyComposition(optics);
    expect(output.enabled).toBe(true);
    post.enabled = false;
    runtime.applyComposition(optics);
    expect(output.enabled).toBe(false);
    runtime.applyComposition(composition({ shapeId: 'wave-frames', materialId: 'matte', environmentId: 'midnight' }));
    expect(output.enabled).toBe(true);
    runtime.applyComposition(optics);
    runtime.dispose();
    expect(output.enabled).toBe(true);
    output.dispose();
  });

  it('keeps Matter, texture and output hooks and updates the live palette in display space', () => {
    const runtime = makeHeadlessRuntime();
    const sphere = composition({ shapeId: 'sphere', materialId: 'optics', environmentId: 'studio' });
    runtime.applyComposition(sphere);
    const material = runtime.mesh.material as THREE.MeshStandardMaterial;
    const shader = compile(material);
    expect(shader.vertexShader).toContain('attribute vec4 optics');
    expect(shader.vertexShader).toContain('vMatterObj = position');
    expect(shader.fragmentShader).toContain('uBreak');
    expect(shader.fragmentShader).toContain('opticsSurface(');
    expect(shader.fragmentShader).toContain('#include <normal_fragment_maps>');
    expect(shader.fragmentShader).toContain('#include <colorspace_fragment>');
    expect(shader.uniforms.shine.value.toArray()).toEqual([11 / 255, 1, 229 / 255]);
    expect(shader.uniforms.scan.value).toBe(false);
    const version = material.version;
    runtime.applyComposition({ ...sphere, materialParams: { color: '#123456', shine: '#fedcba', fire: '#abcdef', scan: true } });
    expect(runtime.mesh.material).toBe(material);
    expect(material.version).toBe(version);
    expect(material.color.getHexString()).toBe('123456');
    expect(shader.uniforms.shine.value.toArray()).toEqual([254 / 255, 220 / 255, 186 / 255]);
    expect(shader.uniforms.fire.value.toArray()).toEqual([171 / 255, 205 / 255, 239 / 255]);
    expect(shader.uniforms.scan.value).toBe(true);
    expect(compile(material).uniforms.shine).toBe(shader.uniforms.shine);
    const opticsKey = material.customProgramCacheKey();
    runtime.applyComposition({ ...sphere, materialId: 'matte', materialParams: materialRegistry.require('matte').defaultParameters });
    const matte = runtime.mesh.material as THREE.Material;
    expect(matte.customProgramCacheKey()).not.toBe(opticsKey);
    expect(compile(matte).fragmentShader).not.toContain('opticsSurface(');
    runtime.dispose();
  });
});

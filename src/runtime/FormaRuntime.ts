import * as THREE from 'three';
import { ResourceRegistry } from 'cc-webgl';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import type { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { loadTexturePack, type LoadedTexturePack, type TexturePackLoader } from '../texture/loader.js';
import type { Composition, EnvironmentHandle, EffectHandle, TextureHandle } from '../types.js';
import { shapeRegistry, materialRegistry, textureRegistry, environmentRegistry, effectRegistry } from '../registry/instances.js';
import { slotKey, changedHotKeys } from './diff.js';
import { ensureGeometryUVs } from './uv.js';
import { MatterLayer, type FlowSampler } from './MatterLayer.js';
import { DEFAULT_SUBJECT_RADIUS } from '../scene/framing.js';
import { createReflectionMap, createReflectionCube } from '../scene/reflections.js';
import { ContactShadow, SHADOW_CASTER_LAYER, type ContactShadowSettings } from '../scene/ContactShadow.js';
import { AtmosphereLayer, environmentTint } from '../scene/AtmosphereLayer.js';
import { approach, introScale, tiltTarget } from './presence.js';

interface Slot<H> {
  registry: ResourceRegistry;
  handle: H | null;
}

export function hasOpticsMotion(c: Composition): boolean {
  return c.materialId === 'optics' && !c.matter && shapeRegistry.get(c.shapeId)?.category === 'optics';
}

/** `deserializeComposition` accepts omitted environment params — every
 * composition exported before environments had parameters carries `{}` — and
 * promises that omitted values fall back to the definition's defaults. That has
 * to hold on both the create and the hot-update path. Without it, Studio builds
 * its directional light at a NaN position, and update() multiplies every
 * light's intensity by an undefined value: a scene lit by NaN renders nothing
 * at all, so importing an older composition blanked the viewport. */
function withEnvironmentDefaults(def: { defaultParameters: object }, params: Record<string, unknown>): Record<string, unknown> {
  return { ...def.defaultParameters, ...params };
}

export interface FormaRuntimeOptions {
  scene: THREE.Scene;
  camera: THREE.Camera;
  renderer: THREE.WebGLRenderer;
  /** Shared post-processing composer (M1) — passed through to effect `create()`.
   * Optional so headless/test runtimes without a real GL context (see
   * `tests/testUtils.ts`) stay constructible; only pass-based effects need it. */
  composer?: EffectComposer;
  /** Restores the colour-management OutputPass to the end of the composer chain
   * (see `createFormaScene`). Effects append their passes when enabled, so the
   * terminator has to be pushed back afterwards or every effect renders in the
   * wrong colour space. Optional for the same reason `composer` is: headless
   * test runtimes have no real chain to reorder. */
  ensureOutputPassLast?: () => void;
  /** Scene-lifetime registry owning the long-lived Mesh wrapper (blueprint §3 pt.3).
   * Caller-supplied so it can be the same instance as a cc-webgl SceneContext's
   * ctx.resources; a fresh one is created if omitted (e.g. headless tests). */
  resources?: ResourceRegistry;
  /** Optional owner cleanup for the scene/bootstrap paired with this runtime. */
  disposeExternal?: () => void;
  /** Explicit host-controlled base URL for optional texture packs. Omit for sync/headless fallback. */
  textureBaseUrl?: string;
  textureLoader?: TexturePackLoader;
  /** Explicit host-controlled base URL for optional HDR environments. */
  environmentBaseUrl?: string;
  /** Gives the object presence: it eases in on load and tilts slightly toward the pointer.
   * Off by default (embeds, tests and exports stay still); skipped under reduced motion. */
  presence?: boolean;
  environmentLoader?: Pick<HDRLoader, 'load'>;
  /** The active HDR or texture finished loading. A stopped player can now
   * redraw once, without restarting its clock. */
  onAssetReady?: () => void;
}

/** Orchestrates the five slots (shape/material/texture/environment/effects) + the single
 * long-lived Mesh, per blueprint §0/§3/§4. Never touches an unrelated slot on a
 * partial composition change. */
export class FormaRuntime {
  readonly scene: THREE.Scene;
  readonly camera: THREE.Camera;
  readonly renderer: THREE.WebGLRenderer;
  readonly composer?: EffectComposer;
  private readonly ensureOutputPassLast?: () => void;
  private bypassedOutput?: OutputPass;
  readonly resources: ResourceRegistry;
  readonly mesh: THREE.Mesh;
  private readonly disposeExternal?: () => void;
  private readonly textureBaseUrl?: string;
  private readonly environmentBaseUrl?: string;
  private readonly onAssetReady?: () => void;
  private readonly environmentLoader: Pick<HDRLoader, 'load'>;
  private readonly textureLoader: TexturePackLoader;
  private textureLoadGeneration = 0;
  private textureLoadAbort?: AbortController;
  private loadedTexturePack: LoadedTexturePack | null = null;
  private textureScale = 1;
  private textureIntensity = 1;
  private environmentLoadGeneration = 0;
  private loadedEnvironment: { target: THREE.WebGLRenderTarget } | null = null;

  private shapeSlot: Slot<THREE.BufferGeometry> = { registry: new ResourceRegistry(), handle: null };
  private materialSlot: Slot<THREE.Material> = { registry: new ResourceRegistry(), handle: null };
  private textureSlot: Slot<TextureHandle> = { registry: new ResourceRegistry(), handle: null };
  private environmentSlot: Slot<EnvironmentHandle> = { registry: new ResourceRegistry(), handle: null };
  private effectsSlot: Slot<EffectHandle[]> = { registry: new ResourceRegistry(), handle: null };

  private _current: Composition | null = null;
  private disposed = false;
  private readonly presenceOn: boolean;
  private introElapsed = 0;
  private opticsTime: number | null = null;
  private tilt = { x: 0, y: 0 };
  private tiltPointer: { x: number; y: number } | null = null;
  private frameScaleValue = 1;
  private readonly frameOffset = new THREE.Vector3();
  /** V2 matter: inactive (draws nothing) unless the composition has `matter` settings. */
  private readonly matter: MatterLayer;
  private readonly shadow: ContactShadow;
  private readonly atmosphere: AtmosphereLayer;

  constructor(opts: FormaRuntimeOptions) {
    this.scene = opts.scene;
    this.camera = opts.camera;
    this.renderer = opts.renderer;
    this.composer = opts.composer;
    this.ensureOutputPassLast = opts.ensureOutputPassLast;
    this.resources = opts.resources ?? new ResourceRegistry();
    this.disposeExternal = opts.disposeExternal;
    this.textureBaseUrl = opts.textureBaseUrl;
    this.textureLoader = opts.textureLoader ?? { loadTexturePack } as TexturePackLoader;
    this.environmentBaseUrl = opts.environmentBaseUrl;
    this.presenceOn = !!opts.presence && !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.onAssetReady = opts.onAssetReady;
    this.environmentLoader = opts.environmentLoader ?? new HDRLoader();
    this.mesh = new THREE.Mesh();
    // THREE.Mesh's no-arg ctor defaults to a fresh BufferGeometry + MeshBasicMaterial.
    // applyComposition() reassigns both on first call, orphaning the defaults —
    // dispose them explicitly here rather than tracking (they're never the mesh's
    // real geometry/material and must not appear in report()).
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.resources.track(this.mesh);
    this.scene.add(this.mesh);
    this.matter = new MatterLayer(this.scene, this.camera, this.renderer, this.composer, this.ensureOutputPassLast);
    this.mesh.layers.enable(SHADOW_CASTER_LAYER);
    this.shadow = new ContactShadow(this.scene);
    this.atmosphere = new AtmosphereLayer(this.scene);
    if (this.presenceOn) this.scene.userData.formaAtRest = <T>(fn: () => T): T => this.atRest(fn);
  }

  /** Runs `fn` with the object at its resting size and orientation (no intro scale, no hover
   * tilt), then puts the presence motion back. Exports use it so they never capture mid-motion. */
  private atRest<T>(fn: () => T): T {
    const scale = this.mesh.scale.clone();
    const position = this.mesh.position.clone();
    const rotation = this.mesh.rotation.clone();
    this.mesh.scale.setScalar(this.frameScaleValue);
    this.mesh.position.copy(this.frameOffset);
    this.mesh.rotation.set(0, 0, 0);
    try {
      return fn();
    } finally {
      this.mesh.scale.copy(scale);
      this.mesh.position.copy(position);
      this.mesh.rotation.copy(rotation);
    }
  }

  /** Per-frame work before each render: matter (motion, Form easing, cursor trail) and
   * the contact shadow. Seconds. A composed scene can opt in to motion on
   * explicit Play. A paused editor can sample the same pose with zero dt. */
  update(dt: number, elapsed: number, useMotionPose = false): void {
    if (this.disposed) return;
    this.matter.update(dt, elapsed, useMotionPose);
    this.updatePresence(dt);
    for (const effect of this.effectsSlot.handle ?? []) effect.updateFrame?.(dt, elapsed);
    this.mesh.visible = !this.matter.active || this.matter.meshVisible;
    this.shadow.setFade(this.matter.surfaceAmount);
    this.shadow.setLiquid(this.matter.liquidAmount, this.matter.liquidDisperse, this.matter.poolFloor);
    this.shadow.render(this.renderer, this.scene);
    this.atmosphere.update(elapsed, this.renderer, this.camera, this.matter.gasAmount);
  }

  /** The intro ease-in and hover tilt. Scales about the origin (the framed object's centre),
   * so the object grows in place; a no-op unless `presence` is on. */
  private updatePresence(dt: number): void {
    if (!this.presenceOn) return;
    this.introElapsed += dt;
    const k = introScale(this.introElapsed, true);
    this.mesh.scale.setScalar(this.frameScaleValue * k);
    this.mesh.position.copy(this.frameOffset).multiplyScalar(k);
    const target = tiltTarget(this.tiltPointer);
    this.tilt.x = approach(this.tilt.x, target.x, dt, 6);
    this.tilt.y = approach(this.tilt.y, target.y, dt, 6);
    if (this.opticsTime === null) {
      this.mesh.rotation.x = this.tilt.x;
      this.mesh.rotation.y = this.tilt.y;
    } else {
      this.opticsTime += dt;
      const t = this.opticsTime;
      this.mesh.rotation.set(
        this.tilt.x + 0.092 * Math.sin(t * 0.41),
        this.tilt.y - 0.235 * Math.sin(t * 0.38),
        0.18 * Math.sin(t * 0.26),
      );
    }
  }

  /** @deprecated Use `update`, which also renders the contact shadow. */
  updateMatter(dt: number, elapsed: number): void {
    this.update(dt, elapsed);
  }

  /** The soft contact shadow under the object (Presentation's Floor shadow controls). */
  setContactShadow(settings: ContactShadowSettings): void {
    this.shadow.set(settings);
  }

  /** Test/introspection hook: the current matter particles, in the shape's unit space. */
  getMatterGeometry(): THREE.BufferGeometry {
    return this.matter.particleGeometry;
  }

  /** Scroll progress through the host element (0 entering the viewport, 1 leaving), for
   * the 'scroll' trigger. */
  setMatterScroll(progress: number, immediate = false): void {
    this.matter.setScroll(progress, immediate);
  }

  replayMatter(): void {
    this.matter.restartLoop();
  }

  /** 0..1: the current matter trigger value (introspection; 0 for Manual). */
  get matterTrigger(): number {
    return this.matter.trigger;
  }

  /** A flow across the viewport for dispersed matter to ride, or null (see MatterLayer.setFlow). */
  setMatterFlow(sampler: FlowSampler | null, gain?: number): void {
    this.matter.setFlow(sampler, gain);
  }

  /** Colours matter from the page instead of from the material, or null to go back. */
  setMatterPalette(palette: { a: readonly [number, number, number]; b: readonly [number, number, number] } | null): void {
    this.matter.setPagePalette(palette);
  }

  /** Disperse and Form as currently shown (after triggers and easing); null with matter off. */
  get matterState(): { disperse: number; form: 'solid' | 'liquid' | 'gas' } | null {
    return this.matter.state;
  }

  /** Pointer in normalized device coordinates for the matter cursor, or null when it leaves. */
  setMatterPointer(ndc: { x: number; y: number } | null): void {
    this.tiltPointer = ndc;
    this.matter.setPointer(ndc);
  }

  get currentComposition(): Composition | null {
    return this._current;
  }

  /** Test/introspection hook — used to assert an unchanged slot's registry instance
   * identity is preserved across a switch (BRIEF acceptance criterion). */
  getSlotRegistry(slot: 'shape' | 'material' | 'texture' | 'environment' | 'effects'): ResourceRegistry {
    switch (slot) {
      case 'shape':
        return this.shapeSlot.registry;
      case 'material':
        return this.materialSlot.registry;
      case 'texture':
        return this.textureSlot.registry;
      case 'environment':
        return this.environmentSlot.registry;
      case 'effects':
        return this.effectsSlot.registry;
    }
  }

  /** Merges scene-lifetime + all four slot reports into one array (blueprint §4). */
  report(): { kind: string; count: number }[] {
    const merged = new Map<string, number>();
    for (const r of [
      this.resources.report(),
      this.shapeSlot.registry.report(),
      this.materialSlot.registry.report(),
      this.textureSlot.registry.report(),
      this.environmentSlot.registry.report(),
      this.effectsSlot.registry.report(),
    ]) {
      for (const { kind, count } of r) merged.set(kind, (merged.get(kind) ?? 0) + count);
    }
    return Array.from(merged.entries()).map(([kind, count]) => ({ kind, count }));
  }

  reportTotal(): number {
    return this.report().reduce((sum, r) => sum + r.count, 0);
  }

  applyComposition(next: Composition): void {
    const prev = this._current;
    const shapeChanged = !prev || slotKey('shape', next) !== slotKey('shape', prev);
    const materialChanged = !prev || slotKey('material', next) !== slotKey('material', prev);
    const envChanged = !prev || slotKey('environment', next) !== slotKey('environment', prev);
    const effectsChanged = !prev || slotKey('effects', next) !== slotKey('effects', prev);

    if (shapeChanged) this.rebuildShapeSlot(next);
    else if (prev) this.updateShapeSlotIfHotParamsChanged(prev, next);

    if (materialChanged) this.rebuildMaterialSlot(next);
    else if (prev) this.updateMaterialSlotIfHotParamsChanged(prev, next);

    const textureChanged = !prev || slotKey('texture', next) !== slotKey('texture', prev);
    if (textureChanged) this.rebuildTextureSlot(next);
    else if (prev) this.updateTextureSlotIfHotParamsChanged(prev, next);

    if (envChanged) this.rebuildEnvironmentSlot(next);
    else if (prev) this.updateEnvironmentSlotIfHotParamsChanged(prev, next);

    if (effectsChanged) this.rebuildEffectsSlot(next);
    else if (prev) this.updateEffectsSlotIfHotParamsChanged(prev, next);

    this.matter.apply(next.matter);
    this.atmosphere.apply(next.atmosphere);
    if (this.presenceOn && (shapeChanged || materialChanged || !!next.matter !== !!prev?.matter)) {
      if (this.opticsTime !== null) this.mesh.rotation.set(this.tilt.x, this.tilt.y, 0);
      this.opticsTime = hasOpticsMotion(next) ? 0 : null;
    }
    // The studio shader already rolls off its highlights. With no post passes, draw
    // straight to the multisampled canvas so the narrow plates keep their edges.
    if (this.bypassedOutput) {
      this.bypassedOutput.enabled = true;
      this.bypassedOutput = undefined;
    }
    if (this.composer && next.materialId === 'optics' && !next.matter && !next.atmosphere) {
      const passes = this.composer.passes;
      const output = passes[passes.length - 1];
      if (output instanceof OutputPass && output.enabled && !passes.some((p, i) => i > 0 && p !== output && p.enabled)) {
        output.enabled = false;
        this.bypassedOutput = output;
      }
    }
    if (!next.matter) this.mesh.visible = true;
    this._current = next;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.bypassedOutput) this.bypassedOutput.enabled = true;
    this.invalidateTexturePackLoad();
    this.invalidateEnvironmentLoad();
    this.shapeSlot.registry.disposeAll();
    this.materialSlot.registry.disposeAll();
    this.textureSlot.registry.disposeAll();
    this.environmentSlot.registry.disposeAll();
    this.effectsSlot.registry.disposeAll();
    this.matter.dispose();
    this.shadow.dispose();
    this.atmosphere.dispose();
    this.resources.disposeAll();
    this.disposeExternal?.();
  }

  // --- shape ---------------------------------------------------------------

  private rebuildShapeSlot(next: Composition): void {
    this.shapeSlot.registry.disposeAll();
    this.shapeSlot.registry = new ResourceRegistry();
    const def = shapeRegistry.require(next.shapeId);
    const geometry = def.create(next.shapeParams as any, { registry: this.shapeSlot.registry });
    ensureGeometryUVs(geometry);
    this.shapeSlot.handle = geometry;
    this.mesh.geometry = geometry;
    this.frameShape();
    this.matter.setShape(geometry, next.shapeId, next.shapeParams);
  }

  /** Keeps very different geometries legible in one viewport without per-shape UI tuning. */
  private frameShape(): void {
    this.mesh.geometry.computeBoundingSphere();
    const sphere = this.mesh.geometry.boundingSphere;
    if (!sphere || sphere.radius <= 0) return;
    const scale = DEFAULT_SUBJECT_RADIUS / sphere.radius;
    this.frameScaleValue = scale;
    this.frameOffset.copy(sphere.center).multiplyScalar(-scale);
    this.mesh.position.copy(this.frameOffset);
    this.mesh.scale.setScalar(scale);
    this.shadow?.placeUnder(this.mesh);
  }

  private updateShapeSlotIfHotParamsChanged(prev: Composition, next: Composition): void {
    const def = shapeRegistry.get(next.shapeId);
    if (!def || !def.update || !this.shapeSlot.handle) return;
    const hot = changedHotKeys(def.parameterSchema, prev.shapeParams, next.shapeParams);
    if (hot.length === 0) return;
    def.update(this.shapeSlot.handle, next.shapeParams as any);
    this.matter.setShape(this.shapeSlot.handle, next.shapeId, next.shapeParams);
    this.shadow.placeUnder(this.mesh);
  }

  // --- material --------------------------------------------------------------

  private rebuildMaterialSlot(next: Composition): void {
    this.materialSlot.registry.disposeAll();
    this.materialSlot.registry = new ResourceRegistry();
    const def = materialRegistry.require(next.materialId);
    const material = def.create(next.materialParams as any, { registry: this.materialSlot.registry });
    this.materialSlot.handle = material;
    this.mesh.material = material;
    this.applyTexture(material);
    this.matter.patchMaterial(material);
    this.syncMatterColor(material, next.materialId);
  }

  private syncMatterColor(material: THREE.Material, materialId: string): void {
    const physical = material as THREE.Material & { color?: THREE.Color; metalness?: number; roughness?: number; transmission?: number };
    // Liquid takes its finish from the material: chrome melts to mercury, glass to water,
    // matte to paint. Materials without these properties keep the default clear liquid.
    const metal = typeof physical.metalness === 'number' ? physical.metalness : 0;
    const transmission = typeof physical.transmission === 'number' ? physical.transmission : 0;
    const clear = metal > 0.5 ? 0 : transmission;
    this.shadow.setLiquidTransmission(clear);
    this.matter.setLiquidLook({
      metal,
      opacity: 1 - clear,
      // Soften the high-frequency panel reflections on the fluid normals.
      // The solid glass keeps its original polished finish.
      roughness: Math.max(physical.roughness ?? 0.2, 0.18 * clear),
    });
    const color = (material as THREE.Material & { color?: THREE.Color }).color;
    this.matter.setColor(color instanceof THREE.Color ? color : new THREE.Color(0xffffff), materialRegistry.get(materialId)?.particleColors);
  }


  private rebuildTextureSlot(next: Composition): void {
    this.invalidateTexturePackLoad();
    this.textureSlot.registry.disposeAll();
    this.textureSlot.registry = new ResourceRegistry();
    const def = textureRegistry.require(next.textureId ?? 'none');
    const textureParams = { ...def.defaultParameters, ...(next.textureParams ?? {}) };
    this.textureScale = Number(textureParams.scale ?? 1);
    this.textureIntensity = Number(textureParams.intensity ?? 1);
    const handle = def.create(textureParams as any, { registry: this.textureSlot.registry });
    this.textureSlot.registry.track(() => handle.dispose());
    this.textureSlot.handle = handle;
    this.applyTexture(this.mesh.material as THREE.Material);
    if (def.pack && this.textureBaseUrl) {
      const generation = this.textureLoadGeneration;
      const controller = new AbortController();
      this.textureLoadAbort = controller;
      Promise.resolve(this.textureLoader.loadTexturePack(def.pack, this.textureBaseUrl, { signal: controller.signal }))
        .then((pack) => {
          if (generation !== this.textureLoadGeneration || this.disposed || this.textureSlot.handle !== handle) {
            pack.dispose();
            return;
          }
          this.loadedTexturePack = pack;
          this.applyTexture(this.mesh.material as THREE.Material);
          this.onAssetReady?.();
        })
        .catch(() => { /* procedural fallback remains active */ });
    }
  }

  private updateTextureSlotIfHotParamsChanged(prev: Composition, next: Composition): void {
    const def = textureRegistry.get(next.textureId ?? 'none');
    const handle = this.textureSlot.handle;
    if (!def || !def.update || !handle) return;
    const hot = changedHotKeys(def.parameterSchema, prev.textureParams ?? {}, next.textureParams ?? {});
    if (hot.length === 0) return;
    def.update(handle, (next.textureParams ?? def.defaultParameters) as any);
    this.textureScale = Number(next.textureParams?.scale ?? 1);
    this.textureIntensity = Number(next.textureParams?.intensity ?? 1);
    this.applyTexture(this.mesh.material as THREE.Material);
  }

  private applyTexture(material: THREE.Material): void {
    const handle = this.textureSlot.handle;
    if (!handle) return;
    handle.apply(material);
    if (this.loadedTexturePack && handle.applyPack) {
      handle.applyPack(material, this.loadedTexturePack, this.loadedTexturePack.intensity * this.textureIntensity, this.textureScale);
    }
  }

  private invalidateTexturePackLoad(): void {
    this.textureLoadGeneration++;
    this.textureLoadAbort?.abort();
    this.textureLoadAbort = undefined;
    this.loadedTexturePack?.dispose();
    this.loadedTexturePack = null;
  }

  private updateMaterialSlotIfHotParamsChanged(prev: Composition, next: Composition): void {
    const def = materialRegistry.get(next.materialId);
    if (!def || !def.update || !this.materialSlot.handle) return;
    const hot = changedHotKeys(def.parameterSchema, prev.materialParams, next.materialParams);
    if (hot.length === 0) return;
    def.update(this.materialSlot.handle, next.materialParams as any);
    this.syncMatterColor(this.materialSlot.handle, next.materialId);
  }

  // --- environment -------------------------------------------------------

  /** Keep the light under the object, including on an off-centre phone crop.
   * PNG export changes the camera just before drawing, after the regular
   * update. Project here so the backdrop uses the actual shot in both paths.
   * The texture covers twice the viewport to keep its edges out of sight. */
  private placeFloorLight(texture: THREE.DataTexture): void {
    const scene = this.scene, before = scene.onBeforeRender;
    const p = new THREE.Vector3();
    const place: THREE.Scene['onBeforeRender'] = (...args) => {
      before.apply(scene, args);
      if (scene.background !== texture) return;
      p.copy(this.shadow.plane.position);
      p.y += this.matter.liquidAmount * (this.matter.poolFloor - p.y);
      p.project(args[2]);
      if (Number.isFinite(p.x + p.y)) texture.offset.set((1 - p.x) / 4, (1 - p.y) / 4);
    };
    scene.onBeforeRender = place;
    this.environmentSlot.registry.track(() => {
      if (scene.onBeforeRender === place) scene.onBeforeRender = before;
    });
  }

  private rebuildEnvironmentSlot(next: Composition): void {
    this.invalidateEnvironmentLoad();
    this.environmentSlot.registry.disposeAll();
    this.environmentSlot.registry = new ResourceRegistry();
    const def = environmentRegistry.require(next.environmentId);
    const params = withEnvironmentDefaults(def, next.environmentParams);
    const handle = def.create(params as any, { registry: this.environmentSlot.registry, scene: this.scene });
    this.environmentSlot.registry.track(() => handle.dispose());
    this.environmentSlot.handle = handle;
    if (handle.floor) this.placeFloorLight(handle.floor.texture);
    // `create` builds the rig at its authored values; this applies the
    // composition's own lighting so a saved or imported one renders as saved.
    def.update?.(handle, params as any);
    // Every environment gets a world to reflect; an HDR, where there is one, replaces
    // this when it finishes loading.
    this.applyReflectionMap(params);

    const hdrPath = def.hdrPath;
    if (!hdrPath || !this.environmentBaseUrl) return;
    const generation = this.environmentLoadGeneration;
    const url = new URL(hdrPath, this.environmentBaseUrl).href;
    this.environmentLoader.load(url, (texture) => {
      if (generation !== this.environmentLoadGeneration || this.disposed || this.environmentSlot.handle !== handle) {
        texture.dispose();
        return;
      }
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      let target: THREE.WebGLRenderTarget | undefined;
      const cube = new THREE.WebGLCubeRenderTarget(128, {
        type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
      });
      try {
        target = pmrem.fromEquirectangular(texture);
        cube.fromEquirectangularTexture(this.renderer, texture);
      } catch {
        target?.dispose();
        cube.dispose();
        return; // keep both procedural maps if either HDR conversion fails
      } finally {
        pmrem.dispose();
        texture.dispose();
      }
      if (generation !== this.environmentLoadGeneration || this.disposed || this.environmentSlot.handle !== handle) {
        target.dispose();
        cube.dispose();
        return;
      }
      this.environmentSlot.registry.track(() => {
        if (this.liquidWorld === cube.texture) {
          this.liquidWorld = null;
          this.matter.setLiquidEnvironment(null);
        }
        cube.dispose();
      });
      this.liquidWorld = cube.texture;
      this.loadedEnvironment = { target };
      this.scene.environment = target.texture;
      // Read now, not at load start: strength/rotation may have changed meanwhile.
      const live = withEnvironmentDefaults(def, this._current?.environmentParams ?? next.environmentParams);
      this.scene.environmentIntensity = Number(live.environmentStrength ?? 1);
      this.scene.environmentRotation.y = THREE.MathUtils.degToRad(Number(live.environmentRotation ?? 0));
      this.syncLiquidEnvironment();
      this.onAssetReady?.();
    }, undefined, () => { /* existing lights remain the fallback */ });
  }

  /** Builds the environment's procedural reflection map (see createReflectionMap) from
   * its background and key light, and owns it in the environment slot. */
  private applyReflectionMap(params: Record<string, unknown>): void {
    const key = this.scene.children.find((o): o is THREE.DirectionalLight => o instanceof THREE.DirectionalLight && o.visible);
    const background = this.environmentSlot.handle?.floor?.room ?? this.scene.background;
    const tint = environmentTint(background, key ? key.color : new THREE.Color(1, 1, 1));
    this.atmosphere.setTint(tint.color, tint.luminance);
    this.shadow.setTint(tint.color, tint.luminance);
    const target = createReflectionMap(this.renderer, background, key ? key.color.clone() : new THREE.Color(1, 1, 1), tint.luminance);
    if (!target) return;
    this.scene.environment = target.texture;
    this.scene.environmentIntensity = Number(params.environmentStrength ?? 1);
    this.scene.environmentRotation.y = THREE.MathUtils.degToRad(Number(params.environmentRotation ?? 0));
    this.environmentSlot.registry.track(() => {
      if (this.scene.environment === target.texture) this.scene.environment = null;
      target.dispose();
    });
    // The liquid reflects the same world, as a cube map it can sample directly.
    const cube = createReflectionCube(this.renderer, background, key ? key.color.clone() : new THREE.Color(1, 1, 1), tint.luminance);
    if (cube) {
      this.liquidWorld = cube.texture;
      this.syncLiquidEnvironment();
      this.environmentSlot.registry.track(() => {
        if (this.liquidWorld === cube.texture) { this.liquidWorld = null; this.matter.setLiquidEnvironment(null); }
        cube.dispose();
      });
    }
  }

  /** The cube map the liquid reflects, with the environment's current strength and turn. */
  private liquidWorld: THREE.CubeTexture | null = null;
  private syncLiquidEnvironment(): void {
    this.matter.setLiquidEnvironment(this.liquidWorld, this.scene.environmentIntensity, this.scene.environmentRotation.y);
  }

  private invalidateEnvironmentLoad(): void {
    this.environmentLoadGeneration++;
    if (this.loadedEnvironment && this.scene.environment === this.loadedEnvironment.target.texture) {
      this.scene.environment = null;
    }
    this.loadedEnvironment?.target.dispose();
    this.loadedEnvironment = null;
  }

  private updateEnvironmentSlotIfHotParamsChanged(prev: Composition, next: Composition): void {
    const def = environmentRegistry.get(next.environmentId);
    if (!def || !def.update || !this.environmentSlot.handle) return;
    const hot = changedHotKeys(def.parameterSchema, prev.environmentParams, next.environmentParams);
    if (hot.length === 0) return;
    const params = withEnvironmentDefaults(def, next.environmentParams);
    def.update(this.environmentSlot.handle, params as any);
    this.scene.environmentIntensity = Number(params.environmentStrength ?? 1);
    this.scene.environmentRotation.y = THREE.MathUtils.degToRad(Number(params.environmentRotation ?? 0));
    this.syncLiquidEnvironment();
  }

  // --- effects -------------------------------------------------------------

  private rebuildEffectsSlot(next: Composition): void {
    this.effectsSlot.registry.disposeAll();
    this.effectsSlot.registry = new ResourceRegistry();
    const handles: EffectHandle[] = [];
    for (const id of next.effectIds) {
      const def = effectRegistry.require(id);
      const params = next.effectParams[id] ?? def.defaultParameters;
      const handle = def.create(params as any, {
        registry: this.effectsSlot.registry,
        scene: this.scene,
        camera: this.camera,
        renderer: this.renderer,
        composer: this.composer,
      });
      this.effectsSlot.registry.track(() => handle.dispose());
      handles.push(handle);
    }
    this.effectsSlot.handle = handles;
    // Each effect above appended its pass to the end of the chain, which just
    // pushed the colour-management terminator into the middle. Put it back.
    this.ensureOutputPassLast?.();
  }

  private updateEffectsSlotIfHotParamsChanged(prev: Composition, next: Composition): void {
    const handles = this.effectsSlot.handle;
    if (!handles) return;
    next.effectIds.forEach((id, i) => {
      const def = effectRegistry.get(id);
      const handle = handles[i];
      if (!def || !def.update || !handle) return;
      const prevParams = prev.effectParams[id] ?? def.defaultParameters;
      const nextParams = next.effectParams[id] ?? def.defaultParameters;
      const hot = changedHotKeys(def.parameterSchema, prevParams, nextParams);
      if (hot.length === 0) return;
      def.update(handle, nextParams as any);
    });
  }
}

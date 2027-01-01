import { useEffect, useRef, useState } from 'react';
import {
  FormaRuntime,
  createFormaScene,
  shapeRegistry,
  materialRegistry,
  textureRegistry,
  environmentRegistry,
  ATMOSPHERE_DEFAULTS,
  type Composition,
  type FormaScene,
  type Framing,
  FrameScheduler,
} from 'forma';
import { registerAllContent } from 'forma/content';

let contentRegistered = false;
export function ensureContentRegistered(): void {
  if (contentRegistered) return;
  registerAllContent();
  contentRegistered = true;
}

export function defaultComposition(): Composition {
  ensureContentRegistered();
  // The opening scene: a chrome Soft Blob on Gradient Sky (owner's pick, 2026-11-09),
  // with atmosphere on (owner's call at the Phase 3 review, 2026-11-11).
  return {
    shapeId: 'soft-blob',
    shapeParams: { ...shapeRegistry.require('soft-blob').defaultParameters },
    materialId: 'chrome',
    materialParams: { ...materialRegistry.require('chrome').defaultParameters },
    textureId: 'none',
    textureParams: {},
    environmentId: 'gradient-sky',
    environmentParams: { ...environmentRegistry.require('gradient-sky').defaultParameters },
    effectIds: [],
    effectParams: {},
    atmosphere: { ...ATMOSPHERE_DEFAULTS },
  };
}

export interface UseFormaRuntimeResult {
  runtime: FormaRuntime | null;
  scene: FormaScene | null;
  scheduler: FrameScheduler | null;
  apply(patch: Partial<Composition>): void;
  current: Composition;
  contextLost: boolean;
  rendererUnavailable: boolean;
  retryRenderer(): void;
}

/** Mounts one `FormaRuntime` + owned scene bootstrap into `hostRef.current` (mount
 * once, per roadmap §6 hook list), exposes an `apply()` that merges a partial patch
 * into the live Composition and re-applies it (React-friendly wrapper). */
export interface UseFormaRuntimeOptions {
  /** Fit the camera to the canvas (see `CreateFormaSceneOptions.framing`). Without it
   * the camera stays at a fixed distance. */
  framing?: Framing;
}

export function useFormaRuntime(hostRef: React.RefObject<HTMLElement>, initialComposition = defaultComposition(), options: UseFormaRuntimeOptions = {}): UseFormaRuntimeResult {
  const [current, setCurrent] = useState<Composition>(() => initialComposition);
  const [scene, setScene] = useState<FormaScene | null>(null);
  const [scheduler, setScheduler] = useState<FrameScheduler | null>(null);
  const schedulerRef = useRef<FrameScheduler | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [rendererUnavailable, setRendererUnavailable] = useState(false);
  const [sceneGeneration, setSceneGeneration] = useState(0);
  const runtimeRef = useRef<FormaRuntime | null>(null);
  const currentRef = useRef(current);
  currentRef.current = current;

  useEffect(() => {
    ensureContentRegistered();
    const el = hostRef.current;
    if (!el) return;
    let formaScene: FormaScene;
    try {
      formaScene = createFormaScene({
        el,
        cameraZ: 3.2,
        framing: options.framing,
        onContextLost: () => {
          setContextLost(true);
          schedulerRef.current?.stop();
        },
        onContextRestored: () => {
          setContextLost(false);
          setSceneGeneration((generation) => generation + 1);
        },
      });
    } catch {
      setRendererUnavailable(true);
      return;
    }
    setRendererUnavailable(false);
    const textureBaseUrl = new URL('textures/', document.baseURI).href;
    const environmentBaseUrl = new URL('environments/', document.baseURI).href;
    const scheduler = new FrameScheduler();
    const runtime = new FormaRuntime({
      scene: formaScene.scene, camera: formaScene.camera, renderer: formaScene.renderer, composer: formaScene.composer,
      ensureOutputPassLast: formaScene.ensureOutputPassLast, disposeExternal: formaScene.dispose,
      textureBaseUrl, environmentBaseUrl, presence: true,
      onAssetReady() {
        if (scheduler.isManual && !formaScene.contextLost) formaScene.render();
      },
    });
    runtime.applyComposition(currentRef.current);
    runtimeRef.current = runtime;
    setScene(formaScene);

    schedulerRef.current = scheduler;
    scheduler.addTask((frame) => {
      // Sample a held ripple or an explicit scroll preview even if the OS
      // now requests stills. A newly opened reduced-motion scene stays at rest.
      const sample = scheduler.isManual && frame.dt === 0 &&
        (frame.elapsed > 0 || currentRef.current.matter?.motion === 'scroll');
      runtime.update(frame.dt, frame.elapsed, sample);
      formaScene.render();
    });

    // The matter cursor reads the pointer over the viewport, in normalized device coordinates.
    const onPointerMove = (event: PointerEvent) => {
      if (scheduler.isManual) return;
      const rect = el.getBoundingClientRect();
      runtime.setMatterPointer({ x: ((event.clientX - rect.left) / rect.width) * 2 - 1, y: -((event.clientY - rect.top) / rect.height) * 2 + 1 });
    };
    const onPointerLeave = () => runtime.setMatterPointer(null);
    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('pointerleave', onPointerLeave);
    // App chooses live playback or a still on its next render. A tick
    // before that choice can give a new still scene a spurious loop pose.
    scheduler.setManual(true);
    setScheduler(scheduler);
    scheduler.start();

    return () => {
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerleave', onPointerLeave);
      scheduler.stop();
      schedulerRef.current = null;
      runtime.dispose();
      runtimeRef.current = null;
      setScene(null);
      setScheduler(null);
    };
    // Re-run only after context restore; hostRef's element identity is stable.
  }, [sceneGeneration]);

  function apply(patch: Partial<Composition>): void {
    const next = { ...currentRef.current, ...patch };
    currentRef.current = next;
    setCurrent(next);
    runtimeRef.current?.applyComposition(next);
  }

  function retryRenderer(): void {
    setSceneGeneration((generation) => generation + 1);
  }

  return { runtime: runtimeRef.current, scene, scheduler, apply, current, contextLost, rendererUnavailable, retryRenderer };
}

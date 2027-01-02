import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { TexturePackLoader } from '../texture/loader.js';
import type { Composition } from '../types.js';
import { FormaRuntime, hasOpticsMotion } from './FormaRuntime.js';
import { replaceRetiredShape } from './retiredShapes.js';
import { createFormaScene, type FormaScene } from '../scene/createFormaScene.js';
import { DEFAULT_FRAMING_FILL } from '../scene/framing.js';
import { moveOffset, AT_REST, type CameraMove, type MoveOffset } from '../scene/cameraMoves.js';
import type { ContactShadowSettings } from '../scene/ContactShadow.js';
import { joinPageCurrent, type PageBridge } from '../bridge/pageBridge.js';

/** How the scene is presented in an embed: the editor's Presentation settings that are
 * not part of the composition itself. Every field is optional. */
export interface EmbedView {
  /** 'transparent' drops the environment's backdrop so the page shows through; the
   * environment still lights and reflects in the object. Default 'environment'. */
  backdrop?: 'environment' | 'transparent';
  /** Camera angle around the object, degrees. Default 0. */
  azimuth?: number;
  /** Camera height angle, degrees, -80..80. Default 0. */
  elevation?: number;
  /** Lens, degrees. Default 50. */
  fov?: number;
  /** Zoom on top of the automatic framing. Default 1. */
  zoom?: number;
  /** Slow turn around the object, degrees per second; 0 is still. Off under reduced motion. */
  spin?: number;
  /** Contact shadow under the object. Default on. */
  shadow?: ContactShadowSettings;
  /** Share of the frame the object takes (see `Framing.fill`). */
  fill?: number;
  /** Where in the element the object sits, 0..1 across and down (see `Framing.anchor`). */
  anchor?: { x: number; y: number };
  /** A slow camera move that loops on top of the angle (see `moveOffset`). Default none.
   * Off under reduced motion. */
  move?: CameraMove;
}

export interface EmbedPlayerOptions {
  view?: EmbedView;
  /** Base URL holding `textures/` and `environments/`. */
  assetBase?: string;
  /** A standalone scene resolves its own files locally, even on a page with other embeds. */
  inlineAssets?: Readonly<Record<string, string>>;
  /** Render resolution cap. Default min(devicePixelRatio, 2). */
  maxPixelRatio?: number;
  /** Build only once the element nears the viewport. Default true. */
  lazy?: boolean;
  /** Join the page current, so a linefield background on the same page and this object
   * move together (see `joinPageCurrent`). Costs nothing alone. Default true. */
  current?: boolean;
  /** How far the page's flow carries dispersed matter, in viewport heights. Default 0.9. */
  flowGain?: number;
}

export interface FormaEmbed {
  /** The live runtime once mounted, else null. */
  readonly runtime: FormaRuntime | null;
  /** Resolves once the scene is mounted and has drawn its first frame. */
  readonly ready: Promise<void>;
  /** Stops and restarts the frame loop (on top of the automatic off-screen pause). */
  pause(): void;
  /** Only pass userInitiated after an explicit request to play a composed scene. */
  resume(options?: { userInitiated?: boolean }): void;
  dispose(): void;
}

/** Plays a composition in `el`: lazy mount, a frame loop that pauses off-screen and in
 * background tabs, the pointer and scroll triggers, reduced motion, and the editor's view
 * settings. The element sets the size; give it a height. Content must be registered. */
export function embedForma(el: HTMLElement, composition: Composition, options: EmbedPlayerOptions = {}): FormaEmbed {
  const view = options.view ?? {};
  const composed = el.hasAttribute('data-forma-composed');
  const preference = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  const turnable = composition.materialId === 'optics' && !composition.matter && !composed;
  let formaScene: FormaScene | null = null;
  let runtime: FormaRuntime | null = null;
  let bridge: PageBridge | null = null;
  let disposed = false;
  let paused = false;
  let requestedMotion = false;
  const reduceMotion = () => preference?.matches && !requestedMotion;
  let onScreen = typeof IntersectionObserver === 'undefined';
  let raf = 0;
  let last = 0;
  let elapsed = 0;
  let spinAngle = THREE.MathUtils.degToRad(view.azimuth ?? 0);
  let tilt = view.elevation ?? 0;
  let drag: PointerEvent | null = null;
  let resolveReady!: () => void;
  let rejectReady!: (error: unknown) => void;
  const ready = new Promise<void>((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
  ready.catch(() => {}); // callers that don't await it shouldn't see an unhandled rejection
  const cleanups: (() => void)[] = [];
  const listen = <K extends keyof HTMLElementEventMap>(target: HTMLElement, type: K, fn: (e: HTMLElementEventMap[K]) => void) => {
    target.addEventListener(type, fn as EventListener, { passive: true });
    cleanups.push(() => target.removeEventListener(type, fn as EventListener));
  };

  let push = 0;
  const placeCamera = (scene: FormaScene, off: MoveOffset = AT_REST) => {
    if (off.push !== push) {
      push = off.push;
      scene.setFramingPlacement({ fill: (view.fill ?? DEFAULT_FRAMING_FILL) * (1 + push) });
    }
    const angle = spinAngle + THREE.MathUtils.degToRad(off.azimuth);
    const elevation = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(tilt + off.elevation, -80, 80));
    const camera = scene.camera;
    const r = Math.max(camera.position.length(), 0.1);
    camera.position.set(r * Math.cos(elevation) * Math.sin(angle), r * Math.sin(elevation), r * Math.cos(elevation) * Math.cos(angle));
    camera.lookAt(0, 0, 0);
  };

  const scrollProgress = (): number => {
    const rect = el.getBoundingClientRect();
    const vh = window.innerHeight || 1;
    return (vh - rect.top) / (vh + rect.height);
  };

  const frame = (now: number) => {
    raf = 0;
    if (!runtime || !formaScene) return;
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    elapsed += dt;
    if (composition.matter?.motion === 'scroll') runtime.setMatterScroll(scrollProgress());
    const reducedMotion = reduceMotion();
    const moving = !!view.move && view.move !== 'none' && !reducedMotion;
    if (view.spin && !reducedMotion && !drag) spinAngle += THREE.MathUtils.degToRad(view.spin) * dt;
    if (moving || (view.spin && !reducedMotion)) placeCamera(formaScene, moving ? moveOffset(view.move!, elapsed) : AT_REST);
    bridge?.step(dt);
    runtime.update(dt, elapsed, requestedMotion);
    formaScene.render();
    schedule();
  };

  const frozen = () => paused || (composed && reduceMotion());
  const running = () => !!runtime && !frozen() && onScreen && !disposed && !(typeof document !== 'undefined' && document.hidden) && !formaScene?.contextLost;
  const schedule = () => {
    if (raf || !running()) return;
    raf = requestAnimationFrame(frame);
  };
  const halt = () => {
    bridge?.resetWake();
    if (drag) {
      const canvas = formaScene?.renderer.domElement;
      if (canvas?.hasPointerCapture(drag.pointerId)) canvas.releasePointerCapture(drag.pointerId);
      drag = null;
    }
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  };
  const wake = () => {
    if (raf || !running()) return;
    last = performance.now(); // no catch-up jump after a pause
    schedule();
  };

  // One pause action for both layers. The background already listens for
  // these events. Ignore our own dispatch so a motion preference never
  // overwrites an explicit pause.
  let sent: Event | null = null;
  const setPaused = (hold: boolean, broadcast = composed) => {
    if (disposed) return;
    paused = hold;
    if (frozen()) halt();
    else wake();
    if (broadcast) {
      sent = new Event(frozen() ? 'linefield:pause' : 'linefield:play');
      window.dispatchEvent(sent);
      sent = null;
    }
  };
  if (composed) {
    const playback = (event: Event) => {
      if (event !== sent) setPaused(event.type === 'linefield:pause', event.type === 'linefield:play' && !!reduceMotion());
    };
    const motion = () => {
      requestedMotion = false;
      setPaused(paused);
    };
    const keyboard = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || reduceMotion()) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('button, input, select, textarea, a[href], [role="button"]'))) return;
      event.preventDefault();
      setPaused(!paused);
    };
    window.addEventListener('linefield:pause', playback);
    window.addEventListener('linefield:play', playback);
    window.addEventListener('keydown', keyboard);
    preference?.addEventListener('change', motion);
    cleanups.push(() => {
      window.removeEventListener('linefield:pause', playback);
      window.removeEventListener('linefield:play', playback);
      window.removeEventListener('keydown', keyboard);
      preference?.removeEventListener('change', motion);
    });
  }

  const mount = () => {
    if (formaScene || disposed) return;
    try {
      formaScene = createFormaScene({
        el,
        framing: { fill: view.fill ?? DEFAULT_FRAMING_FILL, anchor: view.anchor },
        pixelRatio: Math.min(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, options.maxPixelRatio ?? 2),
        onContextLost: halt,
        onResize: () => {
          if (!runtime || !formaScene || formaScene.contextLost || !frozen()) return;
          placeCamera(formaScene, view.move && !reduceMotion() ? moveOffset(view.move, elapsed) : AT_REST);
          bridge?.step();
          formaScene.render();
          if (composed) window.dispatchEvent(new Event('linefield:change'));
        },
        onContextRestored: () => { remount(); },
      });
    } catch (error) {
      el.dataset.formaError = 'webgl';
      rejectReady(error);
      return;
    }
    // Keep the normal loader paths, but give a portable page its own resolver.
    // Never redirect another Three scene on the same page, or fetch missing files.
    const files = options.inlineAssets;
    const root = 'forma:/';
    const manager = files && new THREE.LoadingManager().setURLModifier((url) => {
      const data = files[url.slice(root.length)];
      return data?.startsWith('data:') ? data : 'data:,';
    });
    const base = files ? root : options.assetBase && new URL(options.assetBase, document.baseURI).href;
    runtime = new FormaRuntime({
      scene: formaScene.scene, camera: formaScene.camera, renderer: formaScene.renderer, composer: formaScene.composer,
      ensureOutputPassLast: formaScene.ensureOutputPassLast, disposeExternal: formaScene.dispose,
      presence: hasOpticsMotion(composition),
      textureLoader: manager && new TexturePackLoader(manager),
      environmentLoader: manager && new HDRLoader(manager),
      textureBaseUrl: base ? new URL('textures/', base).href : undefined,
      environmentBaseUrl: base ? new URL('environments/', base).href : undefined,
      onAssetReady() {
        if (frozen() && formaScene && !formaScene.contextLost) formaScene.render();
      },
    });
    runtime.applyComposition(replaceRetiredShape(composition));
    if (turnable) {
      formaScene.renderer.domElement.style.touchAction = 'pan-y pinch-zoom';
      formaScene.renderer.domElement.style.cursor = 'grab';
    }
    runtime.setContactShadow(view.shadow ?? { enabled: true, strength: 0.45, softness: 0.5 });
    // The environment has built its reflections and haze tint from the backdrop by now,
    // so dropping it keeps the object lit as in the editor.
    if (view.backdrop === 'transparent') formaScene.scene.background = null;
    const camera = formaScene.camera;
    camera.fov = view.fov ?? 50;
    camera.zoom = view.zoom ?? 1;
    camera.updateProjectionMatrix();
    formaScene.reframe();
    placeCamera(formaScene);
    if (options.current !== false) {
      bridge = joinPageCurrent({ el, camera, runtime, matter: () => composition.matter, flowGain: options.flowGain, wake: composed });
      bridge.step();
    }
    el.dataset.formaReady = '';
    runtime.update(0, elapsed, requestedMotion);
    formaScene.render();
    if (composed && frozen()) window.dispatchEvent(new Event('linefield:change'));
    resolveReady();
    wake();
  };

  const unmount = () => {
    halt();
    bridge?.dispose();
    bridge = null;
    runtime?.dispose(); // also disposes the scene it was given
    runtime = null;
    formaScene = null;
  };
  const remount = () => {
    unmount();
    mount();
  };

  // The host survives a context restore that replaces the canvas.
  if (turnable) {
    listen(el, 'pointerdown', (event) => {
      const canvas = formaScene?.renderer.domElement;
      if (!canvas || event.target !== canvas || !event.isPrimary || event.button !== 0) return;
      canvas.setPointerCapture(event.pointerId);
      drag = event;
    });
    listen(el, 'lostpointercapture', (event) => { if (event.pointerId === drag?.pointerId) drag = null; });
  }

  // Pointer: the matter cursor and the Near/Over triggers.
  listen(el, 'pointermove', (event) => {
    const rect = el.getBoundingClientRect();
    if (drag && event.pointerId === drag.pointerId && formaScene) {
      spinAngle -= (event.clientX - drag.clientX) * 5 / Math.max(rect.width, 1);
      tilt = THREE.MathUtils.clamp(tilt + THREE.MathUtils.radToDeg((event.clientY - drag.clientY) * 5 / Math.max(rect.height, 1)), -80, 80);
      drag = event;
      placeCamera(formaScene, view.move && !reduceMotion() ? moveOffset(view.move, elapsed) : AT_REST);
      if (paused) formaScene.render();
    }
    runtime?.setMatterPointer({ x: ((event.clientX - rect.left) / rect.width) * 2 - 1, y: -((event.clientY - rect.top) / rect.height) * 2 + 1 });
  });
  listen(el, 'pointerleave', () => runtime?.setMatterPointer(null));

  if (typeof document !== 'undefined') {
    const onVisibility = () => (document.hidden ? halt() : wake());
    document.addEventListener('visibilitychange', onVisibility);
    cleanups.push(() => document.removeEventListener('visibilitychange', onVisibility));
  }

  if (typeof IntersectionObserver !== 'undefined') {
    // One observer with a margin: mounts a little before the element scrolls in, and runs
    // the loop only while some of it is near the screen.
    const observer = new IntersectionObserver((entries) => {
      onScreen = entries[entries.length - 1]!.isIntersecting;
      if (onScreen) {
        mount();
        wake();
      } else {
        halt();
      }
    }, { rootMargin: '200px 0px' });
    observer.observe(el);
    cleanups.push(() => observer.disconnect());
  }
  if (options.lazy === false || typeof IntersectionObserver === 'undefined') mount();

  return {
    get runtime() { return runtime; },
    ready,
    pause() { setPaused(true); },
    resume(opts) {
      requestedMotion = !!(composed && opts?.userInitiated && preference?.matches);
      setPaused(false);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const cleanup of cleanups.splice(0)) cleanup();
      unmount();
      delete el.dataset.formaReady;
    },
  };
}

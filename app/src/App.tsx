import { builtInPresets } from 'forma/content';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Composition, FormaScene, ParamValue } from 'forma';
import { shapeRegistry, materialRegistry, textureRegistry, environmentRegistry, effectRegistry } from 'forma';
import { useFormaRuntime, defaultComposition, ensureContentRegistered } from './hooks/useFormaRuntime';
import { DEFAULT_PRESENTATION, Viewport, type PresentationState } from './components/Viewport';
import { ControlPanel, orderByStage } from './components/ControlPanel';
import { SurpriseMeButton } from './components/SurpriseMeButton';
import { shotPresentation } from './shot';
import { OnboardingHint } from './components/OnboardingHint';
import { currentView, presentationFromView, readSceneLink, sceneLink } from './sceneLink';
import { useReducedMotion } from './hooks/useReducedMotion';

/** The editor frames the object with room around it, so dispersed matter (gas, the
 * liquid puddle) stays in view. Module-level: the runtime reads it once at mount. */
const EDITOR_RUNTIME_OPTIONS = { framing: {} };

/** A scene link (#scene=…) opens that exact scene. Read once at load, outside React (a
 * StrictMode double render would otherwise see the hash already cleared), then cleared so
 * a reload or a later copy of the URL doesn't carry a stale scene. */
// Content registers lazily; a link names registry ids, so register before decoding it.
if (typeof window !== 'undefined') ensureContentRegistered();
const SHARED_SCENE = typeof window !== 'undefined'
  ? readSceneLink(window.location.hash || window.history.state?.formaScene || '') : null;
if (SHARED_SCENE && window.location.hash) history.replaceState({ formaScene: window.location.hash }, '', window.location.pathname + window.location.search);

/** True while a shortcut should NOT fire — focus is in a text input, textarea,
 * select, or contenteditable element (search box, SVG-paste textarea, etc.). */
function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el?.closest?.('input, textarea, select, [contenteditable]');
}

/** The editor: viewport + ControlPanel + top bar (roadmap §6). Holds Composition state
 * via useFormaRuntime, passes apply(patch) down. Loaded only on the editor route
 * (main.tsx), so the homepage doesn't carry the 3D code. */
export default function App() {
  const hostRef = useRef<HTMLDivElement>(null);
  const studies = useMemo(() => builtInPresets().filter((p) => ['optical-glass', 'silver-knot', 'water-study'].includes(p.id)), []);
  const shared = SHARED_SCENE;
  const { runtime, scene, scheduler, apply: applyRaw, current, contextLost, rendererUnavailable, retryRenderer } =
    useFormaRuntime(hostRef, shared?.composition, EDITOR_RUNTIME_OPTIONS);
  const [spin, setSpin] = useState(0);
  const topbarRef = useRef<HTMLDivElement>(null);

  /** The single application boundary. Every path — stage picks, presets,
   * Surprise Me, imports, undo and redo — lands here, so this is where effects
   * are put into stage order. Normalising only inside the stage picker left
   * imported and preset compositions rendering in their stored order. */
  function apply(patch: Partial<Composition>): void {
    applyRaw(patch.effectIds === undefined ? patch : { ...patch, effectIds: orderByStage(patch.effectIds) });
  }
  const [collapsed, setCollapsed] = useState(() => typeof window !== 'undefined' && window.innerWidth <= 640);
  const [presentation, setPresentation] = useState<PresentationState>(() => (shared ? presentationFromView(shared.view, DEFAULT_PRESENTATION) : DEFAULT_PRESENTATION));
  const [previewMode, setPreviewMode] = useState<'object' | 'landing' | 'card' | 'mobile'>('object');
  const [previewCopy, setPreviewCopy] = useState({ eyebrow: 'A DIFFERENT PERSPECTIVE', headline: 'Shape the feeling of a page.', body: 'An object with room for your story.', tone: 'light' as 'light' | 'dark' });
  const reducedMotion = useReducedMotion();
  const [motionPaused, setMotionPaused] = useState(reducedMotion);
  const historyRef = useRef<{ past: Composition[]; future: Composition[] }>({ past: [], future: [] });

  useEffect(() => {
    if (!scheduler) return;
    if (motionPaused || reducedMotion) {
      scheduler.stop();
      if (reducedMotion && scene && runtime) {
        // Stopping before the first animation frame can leave the WebGL buffer
        // empty. Render a fixed-time still now, then once more after async
        // environment assets have had a chance to resolve.
        runtime.update(0, 0);
        scene.render();
        const refresh = window.setTimeout(() => { runtime.update(0, 0); scene.render(); }, 750);
        return () => window.clearTimeout(refresh);
      }
    } else scheduler.start();
  }, [scheduler, motionPaused, reducedMotion, scene, runtime, current, previewMode]);

  // An edit needs a render even if a user paused to inspect a frame.
  useEffect(() => { setMotionPaused(reducedMotion); }, [current, reducedMotion]);

  // A reload of this tab reopens its current composition and camera. A new
  // visit still opens the default because history state belongs to one entry.
  useEffect(() => {
    const save = () => {
      const saved = sceneLink('', current, currentView(scene, presentation, spin));
      history.replaceState({ ...history.state, formaScene: saved }, '');
    };
    const timer = window.setTimeout(save, 90);
    window.addEventListener('pagehide', save);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pagehide', save);
    };
  }, [current, scene, presentation, spin]);

  function replayMotion(): void {
    if (!scheduler || reducedMotion) return;
    if (current.matter?.form === 'liquid' && current.matter.motion === 'manual') {
      applyTracked({ matter: { ...current.matter, motion: 'loop', drive: 'disperse' } });
    }
    runtime?.replayMatter();
    scheduler.stop();
    scheduler.start(); // resets the elapsed clock that drives scene motion
    setMotionPaused(false);
  }

  // The contact shadow is rendered under the object by the runtime; Presentation drives it.
  useEffect(() => {
    if (!runtime || !scene) return;
    runtime.setContactShadow({ enabled: presentation.floorShadow, strength: presentation.shadowStrength, softness: presentation.shadowSoftness });
    if (motionPaused || reducedMotion) {
      runtime.update(0, 0);
      scene.render();
    }
  }, [runtime, scene, motionPaused, reducedMotion, presentation.floorShadow, presentation.shadowStrength, presentation.shadowSoftness]);

  // Reserve a copy area in each preview, and keep the object clear of the
  // editor chrome in Object view.
  useEffect(() => {
    const host = hostRef.current;
    if (!scene || !host) return;
    let redraw = 0;
    const measure = () => {
      if (previewMode !== 'object') {
        if (previewMode === 'landing' && host.clientWidth >= 620) {
          scene.setFramingInsets({ left: host.clientWidth * 0.34 });
        } else {
          scene.setFramingInsets({ bottom: host.clientHeight * 0.24 });
        }
      } else {
        const panel = document.getElementById('forma-control-panel');
        const right = collapsed || !panel ? 0 : panel.offsetWidth;
        const top = topbarRef.current?.offsetHeight ?? 0;
        scene.setFramingInsets({ top, right });
      }

      // The renderer's resize observer clears the drawing buffer. When
      // motion is stopped, repaint after that resize has taken effect.
      cancelAnimationFrame(redraw);
      if (!scheduler?.isRunning) {
        redraw = requestAnimationFrame(() => {
          if (scene.contextLost || scheduler?.isRunning) return;
          if (reducedMotion) runtime?.update(0, 0);
          scene.render();
        });
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
      cancelAnimationFrame(redraw);
    };
  }, [scene, scheduler, runtime, reducedMotion, collapsed, previewMode, presentation.fov, presentation.zoom]);

  function applyTracked(patch: Partial<Composition>): void {
    historyRef.current.past.push(current);
    historyRef.current.future = [];
    apply(patch);
  }

  function undo(): void {
    const previous = historyRef.current.past.pop();
    if (!previous) return;
    historyRef.current.future.unshift(current);
    applyScene(previous);
  }

  function redo(): void {
    const next = historyRef.current.future.shift();
    if (!next) return;
    historyRef.current.past.push(current);
    applyScene(next);
  }

  // `H` toggles the control panel. No modifiers (Cmd/Ctrl+H would hide the browser
  // window on macOS), and never fires while a text input/textarea/select has focus
  // (search box, SVG-paste textarea) — roadmap M3 item 2.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key.toLowerCase() !== 'h' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      setCollapsed((c) => !c);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Debug hook for real (non-DOM-proxy) camera-state verification — app layer only,
  // not published in `forma`'s package.
  useEffect(() => {
    (window as unknown as { __formaDebug?: unknown }).__formaDebug = scene ? { camera: scene.camera } : undefined;
  }, [scene]);

  function onSlotSelect(slot: 'shapeId' | 'materialId' | 'textureId' | 'environmentId', id: string) {
    if (slot === 'shapeId') {
      applyTracked({ shapeId: id, shapeParams: { ...shapeRegistry.require(id).defaultParameters } });
    } else if (slot === 'materialId') {
      applyTracked({ materialId: id, materialParams: { ...materialRegistry.require(id).defaultParameters } });
    } else if (slot === 'textureId') {
      applyTracked({ textureId: id, textureParams: { ...textureRegistry.require(id).defaultParameters } });
    } else {
      applyTracked({ environmentId: id, environmentParams: { ...environmentRegistry.require(id).defaultParameters } });
    }
  }

  function onParamChange(slot: 'shapeParams' | 'materialParams' | 'textureParams' | 'environmentParams', key: string, value: ParamValue) {
    // Environment params may be saved empty (older compositions), so layer the
    // current values over the defaults rather than starting from either alone.
    const base = slot === 'environmentParams'
      ? { ...environmentRegistry.require(current.environmentId).defaultParameters, ...current.environmentParams }
      : current[slot];
    applyTracked({ [slot]: { ...base, [key]: value } } as Partial<Composition>);
  }

  function onEffectStageSelect(stageIds: string[], id: string) {
    const effectIds = current.effectIds.filter((effectId) => !stageIds.includes(effectId));
    const effectParams = { ...current.effectParams };
    if (id !== 'none') {
      effectIds.push(id);
      if (!effectParams[id]) effectParams[id] = { ...effectRegistry.require(id).defaultParameters };
    }
    applyTracked({ effectIds, effectParams });
  }

  function applyScene(composition: Composition): void {
    // A full scene replaces optional layers too. A preset with no matter,
    // for example, must clear the cursor and particles from the prior scene.
    apply({ textureId: 'none', textureParams: {}, matter: undefined, atmosphere: undefined, ...composition });
  }

  function applyComposition(composition: Composition): void {
    historyRef.current.past.push(current);
    historyRef.current.future = [];
    applyScene(composition);
  }

  function onEffectParamChange(id: string, key: string, value: ParamValue) {
    applyTracked({
      effectParams: {
        ...current.effectParams,
        [id]: { ...(current.effectParams[id] ?? effectRegistry.require(id).defaultParameters), [key]: value },
      },
    });
  }

  return (
    <div className="app-shell" data-environment={current.environmentId} data-backdrop={presentation.backdrop} data-panel-collapsed={collapsed}>
      <a className="skip-link" href="#forma-control-panel" onClick={() => setCollapsed(false)}>Skip to editor controls</a>

      {/* The top bar comes first in the document so keyboard users reach the editor's
          actions before the viewer's own controls. */}
      <header className="topbar" ref={topbarRef}>
        <div className="brand">
          for<em>ma</em>
        </div>
        <SurpriseMeButton onApply={(composition, shot) => { applyComposition(composition); setPresentation((current) => ({ ...current, ...shotPresentation(shot) })); }} />
        <button type="button" className="btn" onClick={undo} disabled={historyRef.current.past.length === 0} aria-label="Undo last change">Undo</button>
        <button type="button" className="btn" onClick={redo} disabled={historyRef.current.future.length === 0} aria-label="Redo last change">Redo</button>
        <button
          type="button"
          className="btn"
          onClick={() => applyComposition(defaultComposition())}
          title="Reset to the opening scene"
          data-testid="reset-composition"
        >
          Reset composition
        </button>
        <button
          type="button"
          className="btn panel-collapse-btn"
          onClick={() => setCollapsed((c) => !c)}
          aria-expanded={!collapsed}
          aria-controls="forma-control-panel"
          title="Toggle panel (H)"
          data-testid="panel-toggle"
        >
          {collapsed ? 'Open panel' : 'Close panel'}
        </button>
      </header>

      <main className="viewport-region" aria-label="Preview">
        <div className="context-toolbar" aria-label="Preview context">
          <select aria-label="Open a material study" value="" onChange={(event) => {
            const study = studies.find((p) => p.id === event.target.value);
            if (study) applyComposition(study.composition);
          }}>
            <option value="" disabled>Open a study</option>
            {studies.map((study) => <option key={study.id} value={study.id}>{study.name}</option>)}
          </select>
          <label htmlFor="preview-context">View as</label>
          <select id="preview-context" value={previewMode} onChange={(event) => { setPreviewMode(event.target.value as typeof previewMode); setMotionPaused(reducedMotion); }}>
            <option value="object">Object</option>
            <option value="landing">Landing page</option>
            <option value="card">Card</option>
            <option value="mobile">Mobile page</option>
          </select>
          {previewMode === 'object' && current.matter?.form === 'liquid' &&
            <label className="melt-scrub">Melt <input type="range" min="0" max="1" step="0.01" aria-label="Melt position"
              value={current.matter.disperse} onChange={(e) => applyTracked({ matter: { ...current.matter!, motion: 'manual', disperse: Number(e.target.value) } })} /></label>}
          {previewMode !== 'object' && <details className="context-copy-editor">
            <summary>Edit sample copy</summary>
            <div className="context-copy-fields">
              <label>Eyebrow<input value={previewCopy.eyebrow} maxLength={50} onChange={(event) => setPreviewCopy((current) => ({ ...current, eyebrow: event.target.value }))} /></label>
              <label>Headline<input value={previewCopy.headline} maxLength={90} onChange={(event) => setPreviewCopy((current) => ({ ...current, headline: event.target.value }))} /></label>
              <label>Body<input value={previewCopy.body} maxLength={140} onChange={(event) => setPreviewCopy((current) => ({ ...current, body: event.target.value }))} /></label>
              <label>Text color<select value={previewCopy.tone} onChange={(event) => setPreviewCopy((current) => ({ ...current, tone: event.target.value as 'light' | 'dark' }))}><option value="light">Light</option><option value="dark">Dark</option></select></label>
              <p>Sample copy is for contrast checking. The exported object stays yours to place.</p>
            </div>
          </details>}
        </div>
        <Viewport hostRef={hostRef} scene={scene} scheduler={scheduler} contextLost={contextLost} environmentId={current.environmentId} presentation={presentation} onPresentationChange={(patch) => setPresentation((current) => ({ ...current, ...patch }))} onSpinChange={setSpin} previewMode={previewMode} previewCopy={previewCopy} motionPaused={motionPaused} onMotionPauseChange={setMotionPaused} onReplayMotion={replayMotion} />
        {rendererUnavailable && (
          <div className="viewport-fallback">
            <div className="renderer-message">
              <p role="status">Forma needs WebGL 2 for the live preview. Enable graphics acceleration or try another browser.</p>
              <button type="button" className="btn" onClick={retryRenderer}>Retry preview</button>
            </div>
          </div>
        )}
        {previewMode === 'object' && !rendererUnavailable && <OnboardingHint />}
      </main>

      <ControlPanel
        collapsed={collapsed}
        composition={current}
        scene={scene}
        onSlotSelect={onSlotSelect}
        onParamChange={onParamChange}
        onEffectStageSelect={onEffectStageSelect}
        onEffectParamChange={onEffectParamChange}
        onApplyComposition={applyComposition}
        onImportComposition={applyComposition}
        presentation={presentation}
        onPresentationChange={(patch) => setPresentation((current) => ({ ...current, ...patch }))}
        onMatterChange={(matter) => applyTracked({ matter })}
        onScrollPreview={(progress) => runtime?.setMatterScroll(progress)}
        spin={spin}
        onAtmosphereChange={(atmosphere) => applyTracked({ atmosphere })}
      />
    </div>
  );
}

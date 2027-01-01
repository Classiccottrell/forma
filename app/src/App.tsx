import { builtInPresets, cinematicStudy } from 'forma/content';
import { useEffect, useReducer, useRef, useState } from 'react';
import type { Composition, ParamValue, Preset, Shot } from 'forma';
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
type Choices = Record<string, Record<string, ParamValue>>;
type HistoryEntry = { composition: Composition; view?: PresentationState; cinematic: boolean; offered?: Preset; choices?: Choices };

function shotView(shot: Shot, base = { ...DEFAULT_PRESENTATION, floorShadow: false }): PresentationState {
  return { ...base, ...shotPresentation(shot) };
}

// Validate incoming links against registered content before React's StrictMode double render.
if (typeof window !== 'undefined') ensureContentRegistered();
const presets = typeof window !== 'undefined' ? builtInPresets() : [];
const studies = presets.filter((p) => p.tags?.includes('optics') || ['optical-glass', 'silver-knot', 'water-study'].includes(p.id));
function presetFromHash(hash: string) {
  const cinematic = hash.startsWith('#cinematic=');
  const preset = cinematic ? cinematicStudy(hash.slice('#cinematic='.length)) : presets.find((p) => hash === `#preset=${p.id}`);
  if (!preset) return;
  // Direct sculpture links open their original pose. Picking a preset in the UI only offers a shot.
  const view = preset.shot && (cinematic || preset.tags?.includes('optics')) ? shotView(preset.shot) : undefined;
  return { composition: preset.composition, cinematic, view, offered: view ? undefined : preset };
}
// A first visit, a refresh and a link followed in an open editor must
// restore the same settings. The original hash belongs to this tab entry.
function readOpening(): HistoryEntry | undefined {
  const direct = window.location.hash;
  const hash = direct || history.state?.formaScene;
  if (typeof hash !== 'string') return;
  const shared = readSceneLink(hash);
  const result = shared ? {
    composition: shared.composition,
    view: presentationFromView(shared.view, DEFAULT_PRESENTATION),
    cinematic: !direct && history.state?.formaCinematic === true,
  } : presetFromHash(hash);
  if (result && direct) {
    history.replaceState({ ...history.state, formaScene: hash }, '', window.location.pathname + window.location.search);
  }
  return result;
}
const opening = typeof window !== 'undefined' ? readOpening() : undefined;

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
  const { runtime, scene, scheduler, apply: applyRaw, current, contextLost, rendererUnavailable, retryRenderer } =
    useFormaRuntime(hostRef, opening?.composition, EDITOR_RUNTIME_OPTIONS);
  const topbarRef = useRef<HTMLDivElement>(null);
  const saveImmediately = useRef(false);

  /** The single application boundary. Every path — stage picks, presets,
   * Surprise Me, imports, undo and redo — lands here, so this is where effects
   * are put into stage order. Normalising only inside the stage picker left
   * imported and preset compositions rendering in their stored order. */
  function apply(patch: Partial<Composition>): void {
    saveImmediately.current = patch.shapeId !== undefined;
    applyRaw(patch.effectIds === undefined ? patch : { ...patch, effectIds: orderByStage(patch.effectIds) });
  }
  const [collapsed, setCollapsed] = useState(() => typeof window !== 'undefined' && window.innerWidth <= 640);
  const [cinematic, setCinematic] = useState(opening?.cinematic ?? false);
  const [offered, setOffered] = useState(opening?.offered);
  const studyPicker = useRef<HTMLSelectElement>(null);
  const [presentation, setPresentation] = useState(opening?.view ?? DEFAULT_PRESENTATION);
  const closeShot = current.materialId === 'optics' && presentation.fill > 0.65;
  const [cameraRevision, resetOrbit] = useReducer((n: number) => n + 1, 0);
  const [poseRevision, poseCamera] = useReducer((n: number) => n + 1, 0);
  const [previewMode, setPreviewMode] = useState<'object' | 'landing' | 'card' | 'mobile'>('object');
  const [previewCopy, setPreviewCopy] = useState({ eyebrow: 'A DIFFERENT PERSPECTIVE', headline: 'Shape the feeling of a page.', body: 'An object with room for your story.', tone: 'light' as 'light' | 'dark' });
  const reducedMotion = useReducedMotion();
  const [motionPaused, setMotionPaused] = useState(false);
  // Keep the settings of each finish and room while trying alternatives.
  // Undo restores these choices too. Shared scenes only carry the active pair.
  const choices = useRef<Choices>({});
  const { past, future } = useRef<{ past: HistoryEntry[]; future: HistoryEntry[] }>({ past: [], future: [] }).current;

  // Keep a still chosen while browsing shots after the OS allows motion.
  // Ordinary edits and changes of view leave a viewer's Pause alone.
  useEffect(() => {
    if (reducedMotion && (cinematic || current.materialId === 'optics')) setMotionPaused(true);
  }, [current.materialId, cinematic, reducedMotion]);

  // A reload of this tab reopens its current composition and camera. A new
  // visit still opens the default because history state belongs to one entry.
  useEffect(() => {
    const follow = (event: Event) => {
      // A fragment navigation can dispatch both events. The first one
      // consumes the hash. Back and Forward can also restore an entry
      // whose URL no longer carries a fragment.
      if (event.type === 'hashchange' && !window.location.hash) return;
      const entry = readOpening();
      if (entry) applyTracked(fullScene(entry.composition), entry);
    };
    const save = () => {
      const saved = sceneLink('', current, currentView(scene, presentation));
      history.replaceState({ ...history.state, formaScene: saved, formaCinematic: cinematic }, '');
    };
    // A reload can start before pagehide. Commit scene changes and undo/redo
    // after the camera updates, while still debouncing rapid slider edits.
    let timer: number | undefined;
    if (saveImmediately.current) {
      saveImmediately.current = false;
      save();
    } else timer = window.setTimeout(save, 90);
    window.addEventListener('hashchange', follow);
    window.addEventListener('popstate', follow);
    window.addEventListener('pagehide', save);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('hashchange', follow);
      window.removeEventListener('popstate', follow);
      window.removeEventListener('pagehide', save);
    };
  }, [current, scene, presentation, cinematic]);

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

  useEffect(() => {
    runtime?.setContactShadow({ enabled: presentation.floorShadow, strength: presentation.shadowStrength, softness: presentation.shadowSoftness });
  }, [runtime, presentation.floorShadow, presentation.shadowStrength, presentation.shadowSoftness]);

  // Only Replay restarts the clock. A material, lighting or shadow edit
  // gets one draw at the held time, including the current ripple phase.
  useEffect(() => {
    if (!scheduler || !scene || scene.contextLost) return;
    scheduler.setManual(motionPaused || reducedMotion);
    if (scheduler.isManual) scheduler.step(0);
  }, [scene, scheduler, motionPaused, reducedMotion, current, previewMode,
    presentation.floorShadow, presentation.shadowStrength, presentation.shadowSoftness]);

  // Reserve a copy area in each preview, and keep the object clear of the
  // editor chrome in Object view.
  useEffect(() => {
    const host = hostRef.current;
    if (!scene || !host) return;
    const foreground = host.nextElementSibling;
    let redraw = 0;
    const measure = () => {
      if (previewMode !== 'object' && foreground) {
        // Match the actual line breaks, including edits to the sample copy.
        const frame = host.getBoundingClientRect();
        const copy = foreground.getBoundingClientRect();
        if (previewMode === 'landing' && host.clientWidth >= 620) {
          scene.setFramingInsets({ left: Math.min(frame.width * 0.6, copy.right - frame.left + 16) });
        } else {
          scene.setFramingInsets({ bottom: Math.min(frame.height * 0.6, frame.bottom - copy.top + 12) });
        }
      } else {
        const panel = document.getElementById('forma-control-panel');
        const right = collapsed || !panel ? 0 : panel.offsetWidth;
        let top = topbarRef.current?.offsetHeight ?? 0;
        let bottom = 0;
        if (closeShot) {
          top = document.querySelector('.context-toolbar')?.getBoundingClientRect().bottom || top;
          const tools = document.querySelector('.toolbelt')?.getBoundingClientRect();
          if (tools?.height) bottom = host.clientHeight - tools.top;
        }
        scene.setFramingInsets({ top, right, bottom });
      }

      // The renderer's resize observer clears the drawing buffer. When
      // motion is stopped, repaint after that resize has taken effect.
      cancelAnimationFrame(redraw);
      if (scheduler?.isManual) {
        redraw = requestAnimationFrame(() => {
          if (!scene.contextLost && scheduler.isManual) scheduler.step(0);
        });
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    if (foreground) observer.observe(foreground);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
      cancelAnimationFrame(redraw);
    };
  }, [scene, scheduler, collapsed, previewMode, closeShot, presentation.fov, presentation.zoom]);

  // Only changes that move the camera should restore a view on undo.
  function snapshot(withView: boolean): HistoryEntry {
    const entry = { composition: current, cinematic, offered, choices: choices.current };
    if (!withView) return entry;
    const { azimuth, elevation } = currentView(scene, presentation);
    return { ...entry, view: { ...presentation, azimuth: azimuth!, elevation: elevation! } };
  }

  function restoreView(view: PresentationState) {
    setPresentation(view);
    resetOrbit();
  }

  function applyTracked(patch: Partial<Composition>, next: Partial<Omit<HistoryEntry, 'composition'>> = {}): void {
    past.push(snapshot(!!next.view));
    future.length = 0;
    if (patch.materialId && patch.environmentId) choices.current = {}; // a new scene
    setCinematic(next.cinematic ?? false);
    setOffered(next.offered);
    if (next.view) restoreView(next.view);
    apply(patch);
  }

  function applyCinematic(shapeId: string) {
    const study = cinematicStudy(shapeId);
    if (!study?.shot) return;
    const composition = fullScene(study.composition);
    if (shapeId === current.shapeId) {
      const defaults = shapeRegistry.require(shapeId).defaultParameters;
      // Use the closer shot's smoother geometry only when the original is untouched.
      if (Object.keys(current.shapeParams).some((key) => current.shapeParams[key] !== defaults[key])) {
        composition.shapeParams = current.shapeParams;
      }
    }
    applyTracked(composition, { cinematic: true, view: shotView(study.shot) });
  }

  function selectPreset(preset: Preset) {
    applyTracked(fullScene(preset.composition), { offered: preset });
  }

  function acceptShot() {
    if (!offered?.shot) return;
    const base = offered.tags?.includes('optics') ? undefined : { ...presentation, zoom: 1 };
    applyTracked({}, { view: shotView(offered.shot, base) });
  }

  function resetCamera() {
    const shot = (cinematic || (closeShot && shapeRegistry.require(current.shapeId).category === 'optics')) && cinematicStudy(current.shapeId)?.shot;
    const { fov, azimuth, elevation, zoom, fill, anchorX, anchorY, move } = DEFAULT_PRESENTATION;
    restoreView(shot ? shotView(shot, { ...presentation, zoom }) : { ...presentation, fov, azimuth, elevation, zoom, fill, anchorX, anchorY, move });
  }

  function step(from: HistoryEntry[], to: HistoryEntry[]) {
    const entry = from.pop();
    if (!entry) return;
    to.push(snapshot(!!entry.view));
    choices.current = entry.choices ?? {};
    setCinematic(entry.cinematic);
    setOffered(entry.offered);
    if (entry.view) restoreView(entry.view);
    apply(fullScene(entry.composition));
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
      if (cinematic) return applyCinematic(id);
      applyTracked({ shapeId: id, shapeParams: { ...shapeRegistry.require(id).defaultParameters } });
    } else if (slot === 'textureId') {
      applyTracked({ textureId: id, textureParams: { ...textureRegistry.require(id).defaultParameters } });
    } else {
      if (current[slot] === id) return;
      const material = slot === 'materialId';
      const params = material ? 'materialParams' : 'environmentParams';
      const saved = choices.current[slot + id];
      const registry = material ? materialRegistry : environmentRegistry;
      applyTracked({ [slot]: id, [params]: { ...(saved ?? registry.require(id).defaultParameters) } });
      // Snapshot the old choices before recording the settings we just left.
      choices.current = { ...choices.current, [slot + current[slot]]: current[params] };
    }
  }

  function onParamChange(slot: 'shapeParams' | 'materialParams' | 'textureParams' | 'environmentParams', key: string, value: ParamValue) {
    // Environment params may be saved empty (older compositions), so layer the
    // current values over the defaults rather than starting from either alone.
    const base = slot === 'environmentParams'
      ? { ...environmentRegistry.require(current.environmentId).defaultParameters, ...current.environmentParams }
      : current[slot];
    applyTracked({ [slot]: { ...base, [key]: value } } as Partial<Composition>, { cinematic: cinematic && slot === 'shapeParams' });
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

  function fullScene(composition: Composition): Composition {
    // A full scene replaces optional layers too. A preset with no matter,
    // for example, must clear the cursor and particles from the prior scene.
    return { textureId: 'none', textureParams: {}, matter: undefined, atmosphere: undefined, ...composition };
  }

  function applyComposition(composition: Composition, shot?: Shot): void {
    applyTracked(fullScene(composition), { view: shot && shotView(shot, presentation) });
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
        <div className="composition-actions">
          <SurpriseMeButton onApply={applyComposition} />
          <button type="button" className="btn" onClick={() => step(past, future)} disabled={!past.length} aria-label="Undo last change">Undo</button>
          <button type="button" className="btn" onClick={() => step(future, past)} disabled={!future.length} aria-label="Redo last change">Redo</button>
          <button
            type="button"
            className="btn"
            onClick={() => applyTracked(fullScene(defaultComposition()), { view: cinematic || current.materialId === 'optics' ? DEFAULT_PRESENTATION : undefined })}
            title="Reset to the opening scene"
            data-testid="reset-composition"
          >
            Reset composition
          </button>
        </div>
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

      <main className={previewMode === 'object' ? 'viewport-region' : 'viewport-region context-preview'} aria-label="Preview">
        <div className="context-toolbar" aria-label="Preview context">
          <select ref={studyPicker} aria-label="Open a material study" value="" onChange={(event) => {
            const study = studies.find((p) => p.id === event.target.value);
            if (study) selectPreset(study);
          }}>
            <option value="" disabled>Open a study</option>
            {studies.map((study) => <option key={study.id} value={study.id}>{study.name}</option>)}
          </select>
          <button type="button" className={`btn cinematic-toggle${cinematic ? ' toggle-on' : ''}`} data-testid="cinematic-toggle" aria-pressed={cinematic}
            title={cinematic ? 'Keep this look and stop changing shots with each shape' : 'Apply a matching finish and camera as you browse shapes'}
            onClick={() => cinematic ? setCinematic(false) : applyCinematic(current.shapeId)}>
            Cinematic
          </button>
          <label htmlFor="preview-context">View as</label>
          <select id="preview-context" aria-label="View as" value={previewMode} onChange={(event) => setPreviewMode(event.target.value as typeof previewMode)}>
            <option value="object">Object</option>
            <option value="landing">Landing page</option>
            <option value="card">Card</option>
            <option value="mobile">Mobile page</option>
          </select>
          {previewMode === 'object' && current.matter?.form === 'liquid' &&
            <label className="melt-scrub">Melt <input type="range" min="0" max="1" step="0.01" aria-label="Melt position"
              value={current.matter.disperse} onChange={(e) => applyTracked({ matter: { ...current.matter!, motion: 'manual', disperse: Number(e.target.value) } }, { offered })} /></label>}
          {previewMode === 'object' && offered?.shot &&
            <button type="button" className="btn use-shot" title={`Frame ${offered.name} with its suggested camera`}
              onClick={() => { acceptShot(); studyPicker.current?.focus(); }}>
              Use {offered.shot.lensMm} mm shot
            </button>}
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
        <Viewport hostRef={hostRef} scene={scene} scheduler={scheduler} contextLost={contextLost} environmentId={current.environmentId} presentation={presentation}
          cameraRevision={cameraRevision} poseRevision={poseRevision} onResetCamera={resetCamera}
          onSpinChange={(autoSpin, spinSpeed) => setPresentation(current => ({ ...current, autoSpin, spinSpeed }))}
          previewMode={previewMode} previewCopy={previewCopy} motionPaused={motionPaused} onMotionPauseChange={setMotionPaused} onReplayMotion={replayMotion} />
        {rendererUnavailable && (
          <div className="viewport-fallback">
            <div className="renderer-message">
              <p role="status">Forma needs WebGL 2 for the live preview. Enable graphics acceleration or try another browser.</p>
              <button type="button" className="btn" onClick={retryRenderer}>Retry preview</button>
            </div>
          </div>
        )}
        {previewMode === 'object' && !closeShot && !rendererUnavailable && <OnboardingHint />}
      </main>

      <ControlPanel
        presets={presets}
        cinematic={cinematic}
        offered={offered}
        collapsed={collapsed}
        composition={current}
        scene={scene}
        onSlotSelect={onSlotSelect}
        onParamChange={onParamChange}
        onEffectStageSelect={onEffectStageSelect}
        onEffectParamChange={onEffectParamChange}
        onSelectPreset={selectPreset}
        onUseShot={acceptShot}
        onImportComposition={applyComposition}
        presentation={presentation}
        onPresentationChange={(patch) => {
          if (cinematic) {
            past.push(snapshot(true));
            future.length = 0;
            setCinematic(false);
          }
          if ('azimuth' in patch || 'elevation' in patch) {
            // The stored angles don't follow a drag, so start from the live ones: setting one
            // keeps the other where the user left it.
            const { azimuth, elevation } = currentView(scene, presentation);
            patch = { azimuth, elevation, ...patch };
            poseCamera();
          }
          setPresentation((current) => ({ ...current, ...patch }));
        }}
        onMatterChange={(matter) => applyTracked({ matter })}
        onScrollPreview={(progress) => {
          runtime?.setMatterScroll(progress, scheduler?.isManual);
          if (scheduler?.isManual && !scene?.contextLost) scheduler.step(0);
        }}
        onAtmosphereChange={(atmosphere) => applyTracked({ atmosphere })}
      />
    </div>
  );
}

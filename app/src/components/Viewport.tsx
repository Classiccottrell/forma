import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { moveOffset, AT_REST, type CameraMove, type FormaScene, type FrameScheduler, type MoveOffset } from 'forma';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { download } from '../download';

export interface ViewportProps {
  hostRef: React.RefObject<HTMLDivElement>;
  scene: FormaScene | null;
  scheduler: FrameScheduler | null;
  contextLost: boolean;
  environmentId?: string;
  presentation?: PresentationState;
  onPresentationChange?: (patch: Partial<PresentationState>) => void;
  defaultAutoSpin?: boolean;
  /** Auto-spin as degrees per second around the object (0 while off), for exports. */
  onSpinChange?: (degreesPerSecond: number) => void;
  previewMode?: 'object' | 'landing' | 'card' | 'mobile';
  previewCopy?: { eyebrow: string; headline: string; body: string; tone: 'light' | 'dark' };
  motionPaused?: boolean;
  onMotionPauseChange?: (paused: boolean) => void;
  onReplayMotion?: () => void;
}

export interface PresentationState {
  fov: number;
  azimuth: number;
  elevation: number;
  zoom: number;
  backdrop: 'environment' | 'gradient' | 'transparent';
  floorShadow: boolean;
  shadowStrength: number;
  shadowSoftness: number;
  /** Share of the visible area the object fills (framing `fill`). */
  fill: number;
  /** Where the object sits in the visible area, 0..1 across and down. */
  anchorX: number;
  anchorY: number;
  /** A slow camera move that loops on top of the user's own pose. */
  move: CameraMove;
}

export const DEFAULT_PRESENTATION: PresentationState = { fov: 50, azimuth: 0, elevation: 14, zoom: 1, backdrop: 'environment', floorShadow: true, shadowStrength: 0.45, shadowSoftness: 0.5, fill: 0.5, anchorX: 0.5, anchorY: 0.5, move: 'none' };

/** Mounts the canvas host div, wires OrbitControls (pointer+touch) + auto-spin once
 * `scene` is ready. `prefers-reduced-motion` forces auto-spin off regardless of the
 * toggle state (roadmap §6). */
export function Viewport({ hostRef, scene, scheduler, contextLost, environmentId, presentation, onPresentationChange, defaultAutoSpin = false, onSpinChange, previewMode = 'object', previewCopy, motionPaused = false, onMotionPauseChange, onReplayMotion }: ViewportProps) {
  const reducedMotion = useReducedMotion();
  const [autoSpin, setAutoSpin] = useState(() => defaultAutoSpin && !reducedMotion);
  const [spinSpeed, setSpinSpeed] = useState(2.2);
  const [localPresentation, setLocalPresentation] = useState(DEFAULT_PRESENTATION);
  const [snapshotPending, setSnapshotPending] = useState(false);
  const [snapshotStatus, setSnapshotStatus] = useState('');
  const [guides, setGuides] = useState(false);
  const [guideInsets, setGuideInsets] = useState('0px');
  const activePresentation = presentation ?? localPresentation;
  const wasAutoSpinning = useRef(false);
  const controlsRef = useRef<OrbitControls | null>(null);
  const autoSpinRef = useRef(autoSpin);
  const reducedMotionRef = useRef(reducedMotion);
  // The camera move's offset now applied, its clock, and whether a drag holds it.
  const moveRef = useRef({ t: 0, at: AT_REST, held: false });
  autoSpinRef.current = autoSpin;
  reducedMotionRef.current = reducedMotion;

  useEffect(() => {
    if (!scene) return;
    const controls = new OrbitControls(scene.camera, scene.renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controlsRef.current = controls;
    const onStart = () => {
      moveRef.current.held = true;
      wasAutoSpinning.current = autoSpinRef.current && !reducedMotionRef.current;
      controls.autoRotate = false;
    };
    const onEnd = () => {
      moveRef.current.held = false;
      controls.autoRotate = wasAutoSpinning.current && !reducedMotionRef.current;
    };
    controls.addEventListener('start', onStart);
    controls.addEventListener('end', onEnd);
    return () => {
      controls.removeEventListener('start', onStart);
      controls.removeEventListener('end', onEnd);
      controls.dispose();
      controlsRef.current = null;
    };
  }, [scene]);

  const { fov, zoom, azimuth, elevation } = activePresentation;
  useEffect(() => {
    if (!scene) return;
    const camera = scene.camera as THREE.PerspectiveCamera;
    camera.fov = fov;
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
    // A new lens changes how far the camera must sit to keep the object framed.
    scene.reframe();
  }, [scene, fov, zoom]);

  const { fill, anchorX, anchorY } = activePresentation;
  useEffect(() => {
    scene?.setFramingPlacement({ fill: fill * (1 + moveRef.current.at.push), anchor: { x: anchorX, y: anchorY } });
  }, [scene, fill, anchorX, anchorY]);

  // The camera move: only the change since the last frame is applied, so the user's own
  // orbiting still works; a drag or Pause motion holds it, and it carries on from the new
  // pose. Exports go through formaAtRest, which takes the offset off while they render.
  const { move } = activePresentation;
  const fillRef = useRef(fill);
  fillRef.current = fill;
  const motionPausedRef = useRef(motionPaused);
  motionPausedRef.current = motionPaused;
  useEffect(() => {
    if (!scene || !scheduler || move === 'none' || reducedMotion) return;
    const m = moveRef.current;
    const camera = scene.camera;
    const sphere = new THREE.Spherical();
    const apply = (to: MoveOffset) => {
      sphere.setFromVector3(camera.position);
      sphere.theta += THREE.MathUtils.degToRad(to.azimuth - m.at.azimuth);
      sphere.phi = THREE.MathUtils.clamp(sphere.phi - THREE.MathUtils.degToRad(to.elevation - m.at.elevation), 0.17, Math.PI - 0.17);
      camera.position.setFromSpherical(sphere);
      camera.lookAt(0, 0, 0);
      if (to.push !== m.at.push) scene.setFramingPlacement({ fill: fillRef.current * (1 + to.push) });
      m.at = to;
    };
    m.t = 0;
    const userData = scene.scene.userData;
    const previous = userData.formaAtRest as (<T>(fn: () => T) => T) | undefined;
    userData.formaAtRest = <T,>(fn: () => T): T => {
      const was = m.at;
      apply(AT_REST);
      try {
        return previous ? previous(fn) : fn();
      } finally {
        apply(was);
      }
    };
    const remove = scheduler.addTask(({ dt }) => {
      if (m.held || motionPausedRef.current) return;
      m.t += dt;
      apply(moveOffset(move, m.t));
    });
    return () => {
      remove();
      apply(AT_REST);
      userData.formaAtRest = previous;
    };
  }, [scene, scheduler, move, reducedMotion]);

  // Guides cover the visible area, so they follow the panel as it opens and closes.
  useEffect(() => {
    if (!scene || !guides) return;
    let frame = 0;
    const follow = () => {
      const { top = 0, right = 0, bottom = 0, left = 0 } = scene.framing?.insets ?? {};
      setGuideInsets(`${top}px ${right}px ${bottom}px ${left}px`);
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [scene, guides]);

  // Keyed on turn/tilt alone: re-running on lens, zoom, backdrop or shadow
  // changes would snap a manually orbited camera back to the stored angles.
  useEffect(() => {
    const controls = controlsRef.current;
    if (!scene || !controls) return;
    const camera = scene.camera as THREE.PerspectiveCamera;
    const radius = Math.max(camera.position.length(), 0.1);
    const phi = THREE.MathUtils.degToRad(90 - Math.max(-80, Math.min(80, elevation)));
    const theta = THREE.MathUtils.degToRad(azimuth);
    camera.position.set(radius * Math.sin(phi) * Math.sin(theta), radius * Math.cos(phi), radius * Math.sin(phi) * Math.cos(theta));
    controls.target.set(0, 0, 0);
    controls.update();
  }, [scene, azimuth, elevation]);

  useEffect(() => {
    if (!scene || activePresentation.backdrop === 'environment') return;
    const environmentBackground = scene.scene.background;
    scene.scene.background = null;
    return () => {
      if (scene.scene.background === null) scene.scene.background = environmentBackground;
    };
  }, [scene, environmentId, activePresentation.backdrop]);

  // OrbitControls turns 2π/60 rad per second per unit of speed, decreasing the camera's
  // azimuth: 6° per second per unit, negative.
  useEffect(() => {
    onSpinChange?.(autoSpin ? -6 * spinSpeed : 0);
  }, [autoSpin, spinSpeed]);

  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    controls.autoRotate = autoSpin && !reducedMotion;
    controls.autoRotateSpeed = spinSpeed;
  }, [autoSpin, reducedMotion, spinSpeed, scene]);

  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls || !scheduler) return;
    return scheduler.addTask(() => controls.update());
  }, [scene, scheduler]);

  function changePresentation(patch: Partial<PresentationState>): void {
    if (onPresentationChange) onPresentationChange(patch);
    else setLocalPresentation((current) => ({ ...current, ...patch }));
  }

  async function savePreview(): Promise<void> {
    const host = hostRef.current;
    if (!scene || !host || snapshotPending) return;
    setSnapshotPending(true);
    setSnapshotStatus('');
    try {
      const { contextSnapshot } = await import('../contextSnapshot');
      const blob = await contextSnapshot(scene, host, activePresentation.backdrop);
      download(blob, `forma-${previewMode}-preview.png`);
      setSnapshotStatus('Preview PNG saved.');
    } catch (error) {
      setSnapshotStatus(`Could not save preview. ${(error as Error).message}`);
    } finally {
      setSnapshotPending(false);
    }
  }

  return (
    <>
      <div className={`preview-frame preview-frame-${previewMode}`} data-testid="preview-frame" data-preview-mode={previewMode}>
        {/* First child: the context snapshot reads the copy from the host's next sibling, and
            guides are DOM only, so they never reach a PNG, an embed or a capture. */}
        {guides && <div className="framing-guides" style={{ inset: guideInsets }} aria-hidden="true" data-testid="framing-guides"><i /><i /><i /><i /><b /><b /><b /><b /><s /></div>}
        <div ref={hostRef} className="viewport-host" data-testid="viewport-host" />
        {previewMode !== 'object' && previewCopy && (
          <div className={`preview-foreground preview-foreground-${previewCopy.tone}`} aria-label="Sample page content">
            <span className="preview-eyebrow">{previewCopy.eyebrow}</span>
            <h2>{previewCopy.headline}</h2>
            <p>{previewCopy.body}</p>
            <span className="preview-cta" aria-hidden="true">Explore collection <span>↗</span></span>
          </div>
        )}
      </div>
      {contextLost && <div className="viewport-fallback" role="status">Renderer recovering…</div>}
      <div className="toolbelt">
        <button type="button" className="btn" onClick={() => onMotionPauseChange?.(!motionPaused)} disabled={!scheduler || reducedMotion} data-testid="pause-motion">
          {reducedMotion ? 'Still preview' : motionPaused ? 'Resume motion' : 'Pause motion'}
        </button>
        <button type="button" className="btn" onClick={onReplayMotion} disabled={!scheduler || reducedMotion} data-testid="replay-motion">Replay motion</button>
        <button
          type="button"
          className={`btn${autoSpin ? ' toggle-on' : ''}`}
          onClick={() => setAutoSpin((v) => !v)}
          disabled={reducedMotion}
          title={reducedMotion ? 'Disabled — prefers-reduced-motion is on' : 'Toggle auto-spin'}
          data-testid="auto-spin-toggle"
        >
          {autoSpin ? 'Auto-spin: On' : 'Auto-spin: Off'}
        </button>
        <button type="button" className={`btn${guides ? ' toggle-on' : ''}`} onClick={() => setGuides((v) => !v)} aria-pressed={guides} title="Thirds, golden lines and a 90% safe area" data-testid="guides-toggle">
          {guides ? 'Guides: On' : 'Guides: Off'}
        </button>
        <label className="spin-speed" htmlFor="spin-speed">
          <span>Speed {spinSpeed.toFixed(1)}</span>
          <input
            id="spin-speed"
            type="range"
            min="0"
            max="5"
            step="0.1"
            value={spinSpeed}
            aria-label="Auto-spin speed"
            onChange={(e) => setSpinSpeed(Number(e.target.value))}
          />
        </label>
        <button
          type="button"
          className="btn"
          onClick={() => {
            const controls = controlsRef.current;
            if (!controls) return;
            // OrbitControls.reset() snaps the camera position/target back, but does
            // NOT clear residual rotation momentum accumulated from damping
            // (`_sphericalDelta`/`_panOffset`) — that momentum still fully applies
            // over the following frames regardless of damping factor, dragging the
            // camera away from the reset position again. These fields are
            // intentionally private (no public API for this) — zeroing them directly
            // is the documented workaround for this known OrbitControls behavior.
            const internals = controls as unknown as { _sphericalDelta?: { set(t: number, p: number, r: number): void }; _panOffset?: { set(x: number, y: number, z: number): void } };
            internals._sphericalDelta?.set(0, 0, 0);
            internals._panOffset?.set(0, 0, 0);
            controls.reset();
            // reset() restores the distance saved at mount; framing owns distance.
            scene?.reframe();
            controls.update();
            changePresentation({ fov: DEFAULT_PRESENTATION.fov, azimuth: DEFAULT_PRESENTATION.azimuth, elevation: DEFAULT_PRESENTATION.elevation, zoom: DEFAULT_PRESENTATION.zoom });
          }}
          title="Reset camera to default orbit"
          data-testid="reset-camera"
        >
          Reset view
        </button>
        {previewMode !== 'object' && (
          <button type="button" className="btn" onClick={savePreview} disabled={!scene || contextLost || snapshotPending}>
            {snapshotPending ? 'Saving…' : 'Save preview'}
          </button>
        )}
        <span className="snapshot-status" role="status">{snapshotStatus}</span>
      </div>
    </>
  );
}

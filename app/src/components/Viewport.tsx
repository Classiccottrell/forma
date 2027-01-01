import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { moveOffset, swapOffset, AT_REST, type CameraMove, type FormaScene, type FrameScheduler, type MoveOffset } from 'forma';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { download } from '../download';

export interface ViewportProps {
  hostRef: React.RefObject<HTMLDivElement>;
  scene: FormaScene | null;
  scheduler: FrameScheduler | null;
  contextLost: boolean;
  environmentId?: string;
  presentation: PresentationState;
  cameraRevision: number;
  /** Goes up each time turn or tilt is set, even to the value already stored. */
  poseRevision: number;
  onResetCamera(): void;
  onSpinChange(autoSpin: boolean, spinSpeed: number): void;
  previewMode?: 'object' | 'landing' | 'card' | 'mobile';
  previewCopy?: { eyebrow: string; headline: string; body: string; tone: 'light' | 'dark' };
  motionPaused?: boolean;
  onMotionPauseChange?: (paused: boolean) => void;
  onReplayMotion?: () => void;
}

export interface PresentationState {
  autoSpin: boolean;
  spinSpeed: number;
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

export const DEFAULT_PRESENTATION: PresentationState = { autoSpin: false, spinSpeed: 2.2, fov: 50, azimuth: 0, elevation: 14, zoom: 1, backdrop: 'environment', floorShadow: true, shadowStrength: 0.45, shadowSoftness: 0.5, fill: 0.5, anchorX: 0.5, anchorY: 0.5, move: 'none' };

/** Mounts the canvas host div, wires OrbitControls (pointer+touch) + auto-spin once
 * `scene` is ready. `prefers-reduced-motion` forces auto-spin off regardless of the
 * toggle state (roadmap §6). */
export function Viewport({ hostRef, scene, scheduler, contextLost, environmentId, presentation, cameraRevision, poseRevision, onResetCamera, onSpinChange, previewMode = 'object', previewCopy, motionPaused = false, onMotionPauseChange, onReplayMotion }: ViewportProps) {
  const reducedMotion = useReducedMotion();
  const { autoSpin, spinSpeed } = presentation;
  const [snapshotPending, setSnapshotPending] = useState(false);
  const [snapshotStatus, setSnapshotStatus] = useState('');
  const [guides, setGuides] = useState(false);
  const [guideInsets, setGuideInsets] = useState('0px');
  const controlsRef = useRef<OrbitControls | null>(null);
  // The camera move's offset now applied, its clock, and whether a drag holds it.
  const moveRef = useRef({ t: 0, at: AT_REST, held: false });
  useEffect(() => {
    if (!scene) return;
    const canvas = scene.renderer.domElement;
    const controls = new OrbitControls(scene.camera, canvas);
    // OrbitControls owns the canvas. A native fling on release can eat
    // the first tap on the panel toggle, even on a stationary page.
    const stopFling = (e: TouchEvent) => {
      if (e.touches.length === 1 && e.cancelable) e.preventDefault();
    };
    canvas.addEventListener('touchmove', stopFling, { passive: false });
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controlsRef.current = controls;
    return () => {
      canvas.removeEventListener('touchmove', stopFling);
      controls.dispose();
      controlsRef.current = null;
    };
  }, [scene]);

  const { fov, zoom, azimuth, elevation } = presentation;
  useEffect(() => {
    if (!scene) return;
    const camera = scene.camera as THREE.PerspectiveCamera;
    camera.fov = fov;
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
    // A new lens changes how far the camera must sit to keep the object framed.
    scene.reframe();
  }, [scene, fov, zoom, cameraRevision]);

  const { fill, anchorX, anchorY } = presentation;
  useEffect(() => {
    scene?.setFramingPlacement({ fill: fill * (1 + moveRef.current.at.push), anchor: { x: anchorX, y: anchorY } });
  }, [scene, fill, anchorX, anchorY, cameraRevision]);

  // The camera move: only the change since the last frame is applied, so the user's own
  // orbiting still works; a drag or Pause motion holds it, and it carries on from the new
  // pose. Exports go through formaAtRest, which takes the offset off while they render.
  const { move } = presentation;
  const fillRef = useRef(fill);
  fillRef.current = fill;
  const motionPausedRef = useRef(motionPaused);
  motionPausedRef.current = motionPaused || reducedMotion;
  useEffect(() => {
    if (!scene || !scheduler || move === 'none') return;
    const m = moveRef.current;
    const camera = scene.camera;
    const apply = (to: MoveOffset, step?: number) => {
      const was = m.at;
      m.at = swapOffset(camera, was, to, step);
      if (to.push === was.push) return;
      // Framing keeps up with the push for a resize or a new lens, but it also resets the
      // distance: put that back, or the user's scroll zoom is lost.
      const distance = camera.position.length();
      scene.setFramingPlacement({ fill: fillRef.current * (1 + to.push) });
      camera.position.setLength(distance);
    };
    m.t = 0;
    const userData = scene.scene.userData;
    const previous = userData.formaAtRest as (<T>(fn: () => T) => T) | undefined;
    userData.formaAtRest = <T,>(fn: () => T): T => {
      const was = m.at;
      const position = camera.position.clone();
      const quaternion = camera.quaternion.clone();
      apply(AT_REST);
      try {
        return previous ? previous(fn) : fn();
      } finally {
        // Exactly as it was: worked out again, a view easing down to the limit would jump there.
        apply(was);
        camera.position.copy(position);
        camera.quaternion.copy(quaternion);
        m.at = was;
      }
    };
    const remove = scheduler.addTask(({ dt }) => {
      if (m.held || motionPausedRef.current) return;
      m.t += dt;
      // A Rise never tilts faster than 2.1° a second, so this only eases in what didn't fit near
      // a pole and now does, as when the view is dragged away from it.
      apply(moveOffset(move, m.t), 15 * dt);
    });
    return () => {
      remove();
      apply(AT_REST);
      userData.formaAtRest = previous;
    };
  }, [scene, scheduler, move, cameraRevision]);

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

  // Keyed on setting turn/tilt and explicit resets: re-running on lens, zoom, backdrop or shadow
  // changes would snap a manually orbited camera back to the stored angles.
  useEffect(() => {
    const controls = controlsRef.current;
    if (!scene || !controls) return;
    const camera = scene.camera as THREE.PerspectiveCamera;
    const radius = Math.max(camera.position.length(), 0.1);
    // Drain any damped pan and rotation before applying a precise shot.
    const { enableDamping, autoRotate } = controls;
    controls.enableDamping = controls.autoRotate = false;
    controls.update();
    const phi = THREE.MathUtils.degToRad(90 - Math.max(-80, Math.min(80, elevation)));
    camera.position.setFromSphericalCoords(radius, phi, THREE.MathUtils.degToRad(azimuth));
    // Put the move's turn and tilt back on. Its push is already in the distance.
    const m = moveRef.current;
    m.at = swapOffset(camera, { ...AT_REST, push: m.at.push }, m.at);
    controls.target.set(0, 0, 0);
    controls.update();
    controls.enableDamping = enableDamping;
    controls.autoRotate = autoRotate;
  }, [scene, azimuth, elevation, cameraRevision, poseRevision]);

  useEffect(() => {
    if (!scene || presentation.backdrop === 'environment') return;
    const environmentBackground = scene.scene.background;
    scene.scene.background = null;
    return () => {
      if (scene.scene.background === null) scene.scene.background = environmentBackground;
    };
  }, [scene, environmentId, presentation.backdrop]);

  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls || !scene) return;
    const still = motionPaused || reducedMotion;
    const rotate = autoSpin && !still;
    controls.enableDamping = !still;
    controls.autoRotate = rotate && !moveRef.current.held;
    controls.autoRotateSpeed = spinSpeed;
    const onStart = () => {
      moveRef.current.held = true;
      controls.autoRotate = false;
    };
    const onEnd = () => {
      const m = moveRef.current;
      m.held = false;
      // The resting pose stops at straight down: dragged near it, only this much of a Rise is left on.
      const room = THREE.MathUtils.radToDeg(scene.camera.position.angleTo(new THREE.Vector3(0, -1, 0)));
      m.at = { ...m.at, elevation: Math.min(m.at.elevation, room) };
      controls.autoRotate = rotate;
    };
    const redraw = () => scene.render();
    controls.addEventListener('start', onStart);
    controls.addEventListener('end', onEnd);
    if (still) controls.addEventListener('change', redraw);
    return () => {
      controls.removeEventListener('start', onStart);
      controls.removeEventListener('end', onEnd);
      controls.removeEventListener('change', redraw);
    };
  }, [autoSpin, motionPaused, reducedMotion, spinSpeed, scene]);

  useEffect(() => {
    if (motionPaused || reducedMotion) scene?.render();
  }, [scene, presentation, cameraRevision, motionPaused, reducedMotion]);

  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls || !scheduler) return;
    return scheduler.addTask(({ dt }) => controls.update(dt));
  }, [scene, scheduler]);

  async function savePreview(): Promise<void> {
    const host = hostRef.current;
    if (!scene || !host || snapshotPending) return;
    setSnapshotPending(true);
    setSnapshotStatus('');
    try {
      const { contextSnapshot } = await import('../contextSnapshot');
      const blob = await contextSnapshot(scene, host, presentation.backdrop);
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
          onClick={() => onSpinChange(!autoSpin, spinSpeed)}
          aria-pressed={autoSpin}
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
            min="-10"
            max="10"
            step="0.1"
            value={spinSpeed}
            aria-label="Auto-spin speed"
            onChange={(e) => onSpinChange(autoSpin, Number(e.target.value))}
          />
        </label>
        <button
          type="button"
          className="btn"
          onClick={onResetCamera}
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

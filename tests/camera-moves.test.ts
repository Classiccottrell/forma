import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { AT_REST, moveOffset, MOVE_SECONDS, swapOffset, type CameraMove } from '../src/index.js';

const MOVES = Object.keys(MOVE_SECONDS) as Exclude<CameraMove, 'none'>[];

describe('camera moves', () => {
  it('end each loop where it started, within 0.01°', () => {
    for (const move of MOVES) {
      for (const loop of [1, 2, 7]) {
        const end = moveOffset(move, MOVE_SECONDS[move] * loop - 1e-9);
        expect(Math.abs(end.azimuth)).toBeLessThan(0.01);
        expect(Math.abs(end.elevation)).toBeLessThan(0.01);
        expect(Math.abs(end.push)).toBeLessThan(1e-4);
      }
    }
  });

  it('move as far as the spec says at the middle of the loop', () => {
    expect(moveOffset('drift', MOVE_SECONDS.drift / 4).azimuth).toBeCloseTo(8, 6);
    expect(moveOffset('push', MOVE_SECONDS.push / 2).push).toBeCloseTo(0.1, 6);
    expect(moveOffset('arc', MOVE_SECONDS.arc / 2).azimuth).toBeCloseTo(40, 6);
    expect(moveOffset('rise', MOVE_SECONDS.rise / 2)).toMatchObject({ elevation: expect.closeTo(8, 6), push: expect.closeTo(0.04, 6) });
  });

  it('change smoothly: no step bigger than a frame allows', () => {
    for (const move of MOVES) {
      let prev = moveOffset(move, 0);
      for (let t = 1 / 60; t < MOVE_SECONDS[move] * 2; t += 1 / 60) {
        const next = moveOffset(move, t);
        expect(Math.abs(next.azimuth - prev.azimuth)).toBeLessThan(0.3);
        expect(Math.abs(next.elevation - prev.elevation)).toBeLessThan(0.3);
        prev = next;
      }
    }
  });

  it('stand still for none and scale with amount', () => {
    expect(moveOffset('none', 3)).toEqual({ azimuth: 0, elevation: 0, push: 0 });
    expect(moveOffset('arc', MOVE_SECONDS.arc / 2, 0.5).azimuth).toBeCloseTo(20, 6);
  });
});

describe('swapOffset', () => {
  const { degToRad, radToDeg } = THREE.MathUtils;
  const cameraAt = (turn: number, tilt: number) => {
    const camera = new THREE.PerspectiveCamera();
    camera.position.setFromSphericalCoords(5, degToRad(90 - tilt), degToRad(turn));
    return camera;
  };
  /** Turns, tilts (up is positive) and zooms by hand, as OrbitControls does. */
  const orbit = (camera: THREE.Camera, turn: number, tilt: number, zoom: number) => {
    const s = new THREE.Spherical().setFromVector3(camera.position);
    s.theta += degToRad(turn);
    s.phi -= degToRad(tilt);
    s.radius *= zoom;
    camera.position.setFromSpherical(s.makeSafe());
  };
  const tiltOf = (camera: THREE.Camera) => radToDeg(Math.asin(camera.position.y / camera.position.length()));

  it('comes off to leave exactly the pose the user has made, at any moment of a move', () => {
    for (const move of MOVES) {
      const [camera, own] = [cameraAt(20, 14), cameraAt(20, 14)];
      let at = AT_REST;
      for (let i = 1; i <= MOVE_SECONDS[move] * 2 * 60; i++) {
        at = swapOffset(camera, at, moveOffset(move, i / 60));
        expect(at.elevation).toBeCloseTo(moveOffset(move, i / 60).elevation, 9);
        expect(camera.position.length() * (1 + at.push)).toBeCloseTo(own.position.length(), 9);
        if (i === 200) for (const c of [camera, own]) orbit(c, 35, -30, 1.4);
        const rested = camera.clone();
        expect(swapOffset(rested, at, AT_REST)).toEqual(AT_REST);
        expect(rested.position.distanceTo(own.position)).toBeLessThan(1e-9);
      }
    }
  });

  it('never tilts past 80° in a Rise, and comes back to where it began', () => {
    const camera = cameraAt(0, 80);
    let at = AT_REST;
    for (let i = 1; i <= MOVE_SECONDS.rise * 2 * 60; i++) {
      at = swapOffset(camera, at, moveOffset('rise', i / 60));
      expect(tiltOf(camera)).toBeLessThan(80 + 1e-9);
    }
    swapOffset(camera, at, AT_REST);
    expect(tiltOf(camera)).toBeCloseTo(80, 9);
  });

  it('holds steady when the user drags right underneath at the peak of a Rise', () => {
    const camera = cameraAt(30, 14);
    let at = swapOffset(camera, AT_REST, moveOffset('rise', 6));
    orbit(camera, 0, -180, 1);
    // The resting pose can't be past straight down, so the first frame may settle back once.
    at = swapOffset(camera, at, moveOffset('rise', 6 + 1 / 60));
    for (let i = 2; i <= 12 * 60; i++) {
      const before = camera.quaternion.clone();
      at = swapOffset(camera, at, moveOffset('rise', 6 + i / 60));
      expect(radToDeg(camera.quaternion.angleTo(before))).toBeLessThan(0.1);
    }
  });

  it('eases in what did not fit, by no more than `step` a call', () => {
    const peak = moveOffset('rise', 6);
    // Held at the limit and dragged down to where all of it fits; dragged overhead, and right underneath.
    for (const [from, drag] of [[80, -45], [14, 180], [14, -180]] as const) {
      const camera = cameraAt(30, from);
      let at = swapOffset(camera, AT_REST, peak);
      orbit(camera, 10, drag, 1);
      at = { ...at, elevation: Math.min(at.elevation, tiltOf(camera) + 90) }; // as the editor does on release
      const [own, sudden] = [camera.clone(), camera.clone()];
      swapOffset(own, at, AT_REST);
      swapOffset(sudden, at, peak);
      expect(Math.abs(tiltOf(sudden) - tiltOf(camera))).toBeCloseTo(8, 3); // the jump without `step`
      for (let i = 0; i < 40; i++) {
        const before = tiltOf(camera);
        at = swapOffset(camera, at, peak, 0.25);
        expect(Math.abs(tiltOf(camera) - before)).toBeLessThan(0.25 + 1e-4);
        const rested = camera.clone();
        swapOffset(rested, at, AT_REST);
        expect(rested.position.distanceTo(own.position)).toBeLessThan(1e-8);
      }
      expect(camera.position.distanceTo(sudden.position)).toBeLessThan(1e-8);
    }
  });

  it('holds still when a glide runs on into straight down', () => {
    const peak = moveOffset('rise', 6);
    const camera = cameraAt(30, -90);
    let at = swapOffset(camera, AT_REST, peak);
    const shown = tiltOf(camera);
    for (let glide = 2; glide > 0.01; glide *= 0.92) {
      orbit(camera, 0, -glide, 1);
      at = swapOffset(camera, at, peak, 0.25);
      expect(tiltOf(camera)).toBeCloseTo(shown, 3);
    }
  });

  it('keeps an ordinary Rise on its path at the pace the editor allows', () => {
    const camera = cameraAt(0, 14);
    let at = AT_REST;
    for (let i = 1; i <= MOVE_SECONDS.rise * 2 * 60; i++) {
      const to = moveOffset('rise', i / 60);
      at = swapOffset(camera, at, to, 15 / 60);
      expect(tiltOf(camera)).toBeCloseTo(14 + to.elevation, 9);
    }
  });
});

import { describe, it, expect } from 'vitest';
import { moveOffset, MOVE_SECONDS, type CameraMove } from '../src/index.js';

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

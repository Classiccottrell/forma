import { describe, expect, it } from 'vitest';
import { INTRO_FROM_SCALE, INTRO_SECONDS, MAX_TILT, approach, easeOutCubic, introScale, tiltTarget } from '../src/runtime/presence.js';

describe('presence', () => {
  it('eases from the start scale to full size and stays there', () => {
    expect(introScale(0, true)).toBeCloseTo(INTRO_FROM_SCALE);
    expect(introScale(INTRO_SECONDS, true)).toBe(1);
    expect(introScale(INTRO_SECONDS * 5, true)).toBe(1);
    const mid = introScale(INTRO_SECONDS / 2, true);
    expect(mid).toBeGreaterThan(INTRO_FROM_SCALE);
    expect(mid).toBeLessThan(1);
  });
  it('does nothing when disabled (reduced motion)', () => {
    expect(introScale(0, false)).toBe(1);
  });
  it('easing is clamped and monotonic', () => {
    expect(easeOutCubic(-1)).toBe(0);
    expect(easeOutCubic(2)).toBe(1);
    expect(easeOutCubic(0.6)).toBeGreaterThan(easeOutCubic(0.3));
  });
  it('approach converges without overshoot, whatever the frame time', () => {
    let a = 0;
    let b = 0;
    for (let i = 0; i < 60; i += 1) a = approach(a, 1, 1 / 60, 8);
    for (let i = 0; i < 30; i += 1) b = approach(b, 1, 1 / 30, 8);
    expect(a).toBeCloseTo(b, 5);
    expect(a).toBeLessThanOrEqual(1);
  });
  it('tilts toward the pointer, within limits, and rests when away', () => {
    expect(tiltTarget(null)).toEqual({ x: 0, y: 0 });
    expect(tiltTarget({ x: 1, y: 0 }).y).toBeCloseTo(MAX_TILT);
    expect(tiltTarget({ x: 5, y: -5 })).toEqual({ x: MAX_TILT, y: MAX_TILT });
    expect(tiltTarget({ x: 0, y: 1 }).x).toBeCloseTo(-MAX_TILT);
  });
});

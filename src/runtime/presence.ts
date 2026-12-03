/** Small motion helpers that give the object presence: an ease-in on load and a gentle tilt
 * toward the pointer. Pure, so they are tested without a renderer. */

export const INTRO_SECONDS = 0.9;
/** The object starts at this fraction of its size and grows to full. */
export const INTRO_FROM_SCALE = 0.94;
/** Largest hover tilt, in radians (about 6 degrees). */
export const MAX_TILT = 0.105;

export function easeOutCubic(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - c, 3);
}

/** Size multiplier for the intro at `elapsed` seconds since it began; 1 when finished or disabled. */
export function introScale(elapsed: number, enabled: boolean): number {
  if (!enabled) return 1;
  return INTRO_FROM_SCALE + (1 - INTRO_FROM_SCALE) * easeOutCubic(elapsed / INTRO_SECONDS);
}

/** Moves `current` toward `target`, frame-rate independent (`rate` per second). */
export function approach(current: number, target: number, dt: number, rate: number): number {
  return current + (target - current) * (1 - Math.exp(-rate * Math.max(0, dt)));
}

/** Target tilt (x rotates about the horizontal axis, y about the vertical) for a pointer in
 * normalized device coordinates; zero when the pointer is away. */
export function tiltTarget(pointer: { x: number; y: number } | null): { x: number; y: number } {
  if (!pointer) return { x: 0, y: 0 };
  const clamp = (v: number) => Math.min(1, Math.max(-1, v));
  return { x: -clamp(pointer.y) * MAX_TILT, y: clamp(pointer.x) * MAX_TILT };
}

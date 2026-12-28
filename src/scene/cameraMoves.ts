import * as THREE from 'three';

/** Slow camera moves for a resting shot. Each is a loop that ends exactly where it began,
 * so an embed can repeat it without a jump. Pure, so it is tested without a renderer. */

export type CameraMove = 'none' | 'drift' | 'push' | 'arc' | 'rise';

/** Loop length in seconds for each move. */
export const MOVE_SECONDS: Record<Exclude<CameraMove, 'none'>, number> = { drift: 12, push: 10, arc: 16, rise: 12 };

export interface MoveOffset {
  /** Degrees added to the camera's turn around the object. */
  azimuth: number;
  /** Degrees added to its tilt. */
  elevation: number;
  /** Share added to the framing fill (0.1 = the object 10% larger). */
  push: number;
}

export const AT_REST: MoveOffset = { azimuth: 0, elevation: 0, push: 0 };

/** Where a move has taken the camera `t` seconds in, as an offset from the resting pose.
 * Drift sways 8° either side; Push in eases 10% closer and back; Arc travels 40° round
 * and back; Rise lifts 8° with a 4% push. `amount` (0..1) scales the move. */
export function moveOffset(move: CameraMove, t: number, amount = 1): MoveOffset {
  if (move === 'none') return AT_REST;
  const p = (2 * Math.PI * (t % MOVE_SECONDS[move])) / MOVE_SECONDS[move];
  const out = (0.5 - 0.5 * Math.cos(p)) * amount; // 0, out to 1, back to 0
  if (move === 'drift') return { azimuth: 8 * Math.sin(p) * amount, elevation: 0, push: 0 };
  if (move === 'push') return { azimuth: 0, elevation: 0, push: 0.1 * out };
  if (move === 'arc') return { azimuth: 40 * out, elevation: 0, push: 0 };
  return { azimuth: 0, elevation: 8 * out, push: 0.04 * out };
}

const pose = new THREE.Spherical();
/** The steepest a move tilts the camera: 80° up, as in embeds. */
const TOP = THREE.MathUtils.degToRad(10);

/** Takes the offset `from` off a camera orbiting the origin and puts `to` on, keeping whatever
 * the user has done to the pose since. Returns the offset as applied, because near the top a
 * Rise may not fit: pass it back as the next `from`, and `AT_REST` lands on the user's own pose.
 * `step` is the most its tilt may differ from that of `from`, in degrees: the next calls ease in
 * what that leaves out. */
export function swapOffset(camera: THREE.Camera, from: MoveOffset, to: MoveOffset, step = Infinity): MoveOffset {
  pose.setFromVector3(camera.position);
  pose.theta += THREE.MathUtils.degToRad(to.azimuth - from.azimuth);
  pose.phi += THREE.MathUtils.degToRad(from.elevation);
  const rest = pose.makeSafe().phi; // a drag can leave it past straight down
  const room = Math.max(0, THREE.MathUtils.radToDeg(rest - TOP));
  const elevation = THREE.MathUtils.clamp(Math.min(to.elevation, room), from.elevation - step, from.elevation + step);
  pose.phi = rest - THREE.MathUtils.degToRad(elevation);
  pose.radius *= (1 + from.push) / (1 + to.push);
  camera.position.setFromSpherical(pose);
  camera.lookAt(0, 0, 0);
  return { ...to, elevation };
}

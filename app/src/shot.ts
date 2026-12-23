import { fovForLens, type Shot } from 'forma';
import type { PresentationState } from './components/Viewport';

/** The editor camera for a shot: used by a preset's Use its shot and by Surprise me. */
export const shotPresentation = (shot: Shot): Partial<PresentationState> =>
  ({ fov: fovForLens(shot.lensMm), azimuth: shot.azimuth, elevation: shot.elevation, anchorX: shot.anchor.x, anchorY: shot.anchor.y, fill: shot.fill, move: shot.move });

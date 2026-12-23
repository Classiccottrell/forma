import type { Composition, Shot } from 'forma';
import { surpriseMe, surpriseShot } from 'forma/content';

export interface SurpriseMeButtonProps {
  onApply(composition: Composition, shot: Shot): void;
}

/** Rolls a coherent random `Composition` and a camera shot (roadmap §5) and applies
 * both in one action. */
export function SurpriseMeButton({ onApply }: SurpriseMeButtonProps) {
  return (
    <button type="button" className="btn" data-testid="surprise-me-btn" onClick={() => onApply(surpriseMe(), surpriseShot())}>
      Surprise me
    </button>
  );
}

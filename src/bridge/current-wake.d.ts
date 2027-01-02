// Paired with Linefield's interactions/current-wake.js. The host owns the clock.
import type { CurrentCursor, PageCurrent } from './current.js';

export declare function createCurrentWake(options: {
  host: HTMLElement;
  current: PageCurrent;
  cursor: CurrentCursor;
}): {
  step(seconds: number): void;
  reset(): void;
  destroy(): void;
};

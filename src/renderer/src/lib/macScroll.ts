import type { ScrollSpeed } from '@shared/types';

/**
 * How far the wheel or touchpad moves, in pixels, for one scroll step on the
 * Mac. A step moves a Mac window by about a line, and noVNC sends only one per
 * wheel event however far it moved, so a full wheel notch (100) barely scrolls.
 */
const PIXELS_PER_STEP: Record<ScrollSpeed, number> = { slow: 50, normal: 20, fast: 10 };
const PIXELS_PER_LINE = 100 / 3;
const PIXELS_PER_PAGE = 500;
/** A hard touchpad flick must not queue up scrolling that outlasts it. */
const MAX_STEPS_PER_EVENT = 30;

/** Turns wheel movement into whole steps and carries the remainder to the next event. */
export class ScrollSteps {
  private x = 0;
  private y = 0;

  add(deltaX: number, deltaY: number, deltaMode: number, speed: ScrollSpeed): { x: number; y: number } {
    const unit = (deltaMode === 0 ? 1 : deltaMode === 1 ? PIXELS_PER_LINE : PIXELS_PER_PAGE) / PIXELS_PER_STEP[speed];
    // A change of direction starts afresh, so it is felt at once.
    if (deltaX * this.x < 0) this.x = 0;
    if (deltaY * this.y < 0) this.y = 0;
    this.x += deltaX * unit;
    this.y += deltaY * unit;
    const x = Math.trunc(this.x);
    const y = Math.trunc(this.y);
    this.x -= x;
    this.y -= y;
    return { x: limit(x), y: limit(y) };
  }
}

function limit(steps: number): number {
  return Math.max(-MAX_STEPS_PER_EVENT, Math.min(MAX_STEPS_PER_EVENT, steps));
}

/**
 * Replaces each real wheel event over the remote screen with one event per
 * step, each large enough for noVNC to pass on. Returns a function that undoes it.
 */
export function installMacScroll(screen: HTMLElement, speed: () => ScrollSpeed): () => void {
  const steps = new ScrollSteps();
  const onWheel = (event: WheelEvent): void => {
    if (!event.isTrusted || !(event.target instanceof HTMLCanvasElement)) return;
    event.preventDefault();
    event.stopPropagation();
    const { x, y } = steps.add(event.deltaX, event.deltaY, event.deltaMode, speed());
    const send = (deltaX: number, deltaY: number): void => {
      event.target!.dispatchEvent(
        new WheelEvent('wheel', {
          deltaX,
          deltaY,
          clientX: event.clientX,
          clientY: event.clientY,
          buttons: event.buttons,
          bubbles: true,
          cancelable: true
        })
      );
    };
    for (let i = 0; i < Math.abs(x); i += 1) send(Math.sign(x) * 100, 0);
    for (let i = 0; i < Math.abs(y); i += 1) send(0, Math.sign(y) * 100);
  };
  screen.addEventListener('wheel', onWheel, { capture: true, passive: false });
  return () => screen.removeEventListener('wheel', onWheel, { capture: true });
}

/**
 * Turns pointer drags and wheel movement into whole rotary detents, keeping the remainder
 * so slow movement still adds up. Dragging up or scrolling up is clockwise (positive), as
 * with a volume knob in audio software.
 */

/** Vertical drag per detent, in CSS pixels. */
export const DRAG_PX_PER_DETENT = 16;
/** Wheel movement per detent, in pixels; one mouse-wheel notch is about 100. */
export const WHEEL_PX_PER_DETENT = 50;

export class Detents {
  private rest = 0;
  private readonly step: number;

  constructor(step: number) {
    this.step = step;
  }

  /** Add upward movement in pixels (negative for down); returns the whole detents crossed. */
  add(px: number): number {
    this.rest += px;
    const n = Math.trunc(this.rest / this.step);
    this.rest -= n * this.step;
    return n === 0 ? 0 : n;
  }
}

/** Pixels from a WheelEvent's `deltaY` and `deltaMode` (0 pixels, 1 lines, 2 pages), up positive. */
export function wheelPx(deltaY: number, deltaMode: number): number {
  const scale = deltaMode === 1 ? 40 : deltaMode === 2 ? 800 : 1;
  return -deltaY * scale;
}

/**
 * Local zoom and pan of the video, as pure functions.
 *
 * The frame is the video fitted inside the stage ("contain") and centred.
 * `scale` multiplies that fitted size; 1 shows the whole display. `panX`/`panY`
 * move the frame's centre away from the stage's centre, in CSS pixels.
 */

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface View {
  readonly scale: number;
  readonly panX: number;
  readonly panY: number;
}

export const MAX_SCALE = 6;
export const HOME: View = { scale: 1, panX: 0, panY: 0 };

/** Largest size with the video's aspect that fits inside the stage. */
export function containSize(stage: Size, aspect: number): Size {
  if (stage.width <= 0 || stage.height <= 0 || !(aspect > 0)) return { width: 0, height: 0 };
  if (stage.width / stage.height > aspect) {
    return { width: stage.height * aspect, height: stage.height };
  }
  return { width: stage.width, height: stage.width / aspect };
}

/** The scale at which the fitted frame covers the stage in both directions: no bands. */
export function fillScale(stage: Size, aspect: number): number {
  const fit = containSize(stage, aspect);
  if (fit.width <= 0) return 1;
  return Math.min(MAX_SCALE, Math.max(stage.width / fit.width, stage.height / fit.height));
}

/**
 * Keep the frame over the stage: along an axis where the zoomed frame is larger than the
 * stage, its edges may not come inside the stage's; where it is smaller, it stays centred.
 */
export function clampView(view: View, stage: Size, aspect: number): View {
  const scale = Math.min(MAX_SCALE, Math.max(1, view.scale));
  const fit = containSize(stage, aspect);
  const maxX = Math.max(0, (fit.width * scale - stage.width) / 2);
  const maxY = Math.max(0, (fit.height * scale - stage.height) / 2);
  return {
    scale,
    panX: Math.min(maxX, Math.max(-maxX, view.panX)) || 0,
    panY: Math.min(maxY, Math.max(-maxY, view.panY)) || 0,
  };
}

/**
 * Zoom to `scale`, keeping the point under `focus` still. `focus` is relative to the
 * stage's centre, in CSS pixels.
 */
export function zoomAt(
  view: View,
  scale: number,
  focus: { x: number; y: number },
  stage: Size,
  aspect: number,
): View {
  const next = Math.min(MAX_SCALE, Math.max(1, scale));
  const ratio = next / view.scale;
  return clampView(
    {
      scale: next,
      panX: focus.x - (focus.x - view.panX) * ratio,
      panY: focus.y - (focus.y - view.panY) * ratio,
    },
    stage,
    aspect,
  );
}

export function panBy(view: View, dx: number, dy: number, stage: Size, aspect: number): View {
  return clampView({ ...view, panX: view.panX + dx, panY: view.panY + dy }, stage, aspect);
}

/** Whether the view is (close enough to) the fill view. */
export function isFill(view: View, stage: Size, aspect: number): boolean {
  const fill = fillScale(stage, aspect);
  return fill > 1.001 && Math.abs(view.scale - fill) < 0.001;
}

/**
 * A point on the screen, given the frame's on-screen rectangle (after zoom), to display
 * pixels in `[0, coded - 1]`. Returns null when the point is outside the frame.
 */
export function toDevice(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  coded: Size,
): { x: number; y: number } | null {
  if (rect.width <= 0 || rect.height <= 0 || coded.width <= 0 || coded.height <= 0) return null;
  const nx = (clientX - rect.left) / rect.width;
  const ny = (clientY - rect.top) / rect.height;
  if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return null;
  return {
    x: Math.min(coded.width - 1, Math.max(0, Math.floor(nx * coded.width))),
    y: Math.min(coded.height - 1, Math.max(0, Math.floor(ny * coded.height))),
  };
}

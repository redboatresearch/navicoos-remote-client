/**
 * Input on the video stage: local zoom and pan, and touches sent to the display.
 *
 * Plain DOM code. It positions the frame and the trackpad cursor itself, so nothing
 * re-renders per pointer move; the app hears about zoom and the pointer readout
 * through `StageEvents`.
 *
 * - Lock: nothing works; any touch or wheel calls `locked()` so the app can flash a lock.
 * - View: one finger or the left button pans, two fingers pinch and pan, the wheel zooms.
 * - Ctrl, direct: one finger or the left button touches the display where it lands.
 * - Ctrl, trackpad: one finger moves a cursor by its own movement; a tap taps at the
 *   cursor; press, pause and move drags. The cursor is hidden until the first touch.
 * - Always (except Lock): two fingers pinch and pan, ctrl+wheel zooms, middle-drag pans.
 */

import { wheelPx } from "./rotary.ts";
import {
  clampView,
  containSize,
  fillScale,
  HOME,
  isFill,
  panBy,
  type Size,
  toDevice,
  type View,
  zoomAt,
} from "./viewport.ts";

export type Mode = "lock" | "view" | "ctrl";
export type Pad = "direct" | "trackpad";
export type Point = { readonly x: number; readonly y: number };

export interface StageEvents {
  /** The local view changed. `fill` is true when it is exactly the no-bands fill view. */
  view(view: View, fill: boolean): void;
  /** Display coordinates under the pointer or trackpad cursor, or null. */
  pointer(p: Point | null): void;
  /** Send a touch. Only called while `canTouch()` is true. */
  touch(x: number, y: number, e: 0 | 1 | 2): void;
  /** Ctrl mode is on and the relay says touch is available. */
  canTouch(): boolean;
  /** The display's touch coordinate space (session codedWidth/codedHeight), or null before a session. */
  coded(): Size | null;
  /** Input arrived while in Lock. */
  locked(): void;
}

/** Minimum gap between touch moves sent to the relay (about 60 Hz). */
const MOVE_INTERVAL_MS = 16;
/** Trackpad: a press held this long without moving becomes a drag. */
const DRAG_HOLD_MS = 350;
/** Trackpad: movement under this many CSS px still counts as a tap. */
const TAP_SLOP_PX = 8;
const TAP_MAX_MS = 300;

type Gesture =
  | { kind: "none" }
  | { kind: "done" } // a pinch ended; ignore fingers until all are up
  | { kind: "pinch"; dist: number; scale: number; mid: Point }
  | { kind: "pan"; last: Point }
  | { kind: "direct"; last: Point }
  | {
      kind: "pad";
      start: Point;
      last: Point;
      at: number;
      moved: boolean;
      dragging: boolean;
      timer: ReturnType<typeof setTimeout>;
    };

export class StageInput {
  private readonly stage: HTMLElement;
  private readonly frame: HTMLElement;
  private readonly cursor: HTMLElement;
  private readonly events: StageEvents;
  private mode: Mode = "view";
  private pad: Pad = "direct";
  private aspect = 16 / 9;
  private size: Size = { width: 0, height: 0 };
  private view: View = HOME;
  private keepFill = false;
  private readonly pointers = new Map<number, Point>();
  private gesture: Gesture = { kind: "none" };
  private cursorAt: Point | null = null;
  private lastMoveSent = 0;
  private readonly resize: ResizeObserver;
  private readonly off: (() => void)[] = [];

  constructor(stage: HTMLElement, frame: HTMLElement, cursor: HTMLElement, events: StageEvents) {
    this.stage = stage;
    this.frame = frame;
    this.cursor = cursor;
    this.events = events;
    stage.style.touchAction = "none";
    this.resize = new ResizeObserver(() => this.measure());
    this.resize.observe(stage);
    this.listen("pointerdown", (e) => this.down(e as PointerEvent));
    this.listen("pointermove", (e) => this.move(e as PointerEvent));
    this.listen("pointerup", (e) => this.up(e as PointerEvent));
    this.listen("pointercancel", (e) => this.up(e as PointerEvent));
    this.listen("pointerleave", (e) => {
      if ((e as PointerEvent).pointerType === "mouse" && this.gesture.kind === "none") {
        this.events.pointer(this.pad === "trackpad" ? this.cursorAt : null);
      }
    });
    this.listen("wheel", (e) => this.wheel(e as WheelEvent), { passive: false });
    this.listen("contextmenu", (e) => e.preventDefault());
    this.measure();
  }

  destroy(): void {
    this.cancelGesture();
    this.resize.disconnect();
    for (const f of this.off) f();
  }

  setMode(mode: Mode, pad: Pad): void {
    if (mode === this.mode && pad === this.pad) return;
    this.cancelGesture();
    this.mode = mode;
    this.pad = pad;
    if (mode !== "ctrl" || pad !== "trackpad") this.showCursor(null);
  }

  /** Width / height of the decoded picture as it should be shown. */
  setAspect(aspect: number): void {
    if (!(aspect > 0) || Math.abs(aspect - this.aspect) < 1e-6) return;
    this.aspect = aspect;
    this.layout();
  }

  /** Back to the whole display. Ignored in Lock. */
  reset(): void {
    if (this.mode === "lock") return;
    this.userView(HOME);
  }

  /** Zoom so the display covers the stage with no bands, centred. Ignored in Lock. */
  fill(): void {
    if (this.mode === "lock") return;
    this.keepFill = true;
    this.setView(this.fillView());
  }

  private listen(type: string, fn: (e: Event) => void, opts?: AddEventListenerOptions): void {
    this.stage.addEventListener(type, fn, opts);
    this.off.push(() => this.stage.removeEventListener(type, fn, opts));
  }

  private measure(): void {
    this.size = { width: this.stage.clientWidth, height: this.stage.clientHeight };
    this.layout();
  }

  private layout(): void {
    const fit = containSize(this.size, this.aspect);
    const f = this.frame.style;
    f.width = `${fit.width}px`;
    f.height = `${fit.height}px`;
    f.left = `${(this.size.width - fit.width) / 2}px`;
    f.top = `${(this.size.height - fit.height) / 2}px`;
    this.setView(this.keepFill ? this.fillView() : this.view);
  }

  private fillView(): View {
    return { scale: fillScale(this.size, this.aspect), panX: 0, panY: 0 };
  }

  /** A view the user chose by zooming or panning: it no longer follows Fill. */
  private userView(v: View): void {
    this.keepFill = false;
    this.setView(v);
  }

  private setView(v: View): void {
    this.view = clampView(v, this.size, this.aspect);
    const { scale, panX, panY } = this.view;
    this.frame.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
    this.cursor.style.setProperty("--inv-scale", String(1 / scale));
    this.events.view(this.view, isFill(this.view, this.size, this.aspect));
  }

  /** Stage-centre-relative position of a client point. */
  private fromCentre(p: Point): Point {
    const r = this.stage.getBoundingClientRect();
    return { x: p.x - r.left - r.width / 2, y: p.y - r.top - r.height / 2 };
  }

  private device(p: Point, clamp: boolean): Point | null {
    const coded = this.events.coded();
    if (!coded) return null;
    const r = this.frame.getBoundingClientRect();
    const q = clamp
      ? {
          x: Math.min(r.right - 0.01, Math.max(r.left, p.x)),
          y: Math.min(r.bottom - 0.01, Math.max(r.top, p.y)),
        }
      : p;
    return toDevice(q.x, q.y, r, coded);
  }

  private showCursor(p: Point | null): void {
    this.cursorAt = p;
    const coded = this.events.coded();
    if (!p || !coded) {
      this.cursor.hidden = true;
      return;
    }
    this.cursor.hidden = false;
    this.cursor.style.left = `${((p.x + 0.5) / coded.width) * 100}%`;
    this.cursor.style.top = `${((p.y + 0.5) / coded.height) * 100}%`;
    this.events.pointer(p);
  }

  private down(e: PointerEvent): void {
    e.preventDefault();
    if (this.mode === "lock") {
      this.events.locked();
      return;
    }
    if (e.pointerType === "mouse" && e.button !== 0 && e.button !== 1) return;
    try {
      this.stage.setPointerCapture(e.pointerId);
    } catch {
      // synthetic events have no capturable pointer
    }
    const p = { x: e.clientX, y: e.clientY };
    this.pointers.set(e.pointerId, p);

    if (this.pointers.size === 2) {
      this.cancelGesture(true);
      const [a, b] = [...this.pointers.values()] as [Point, Point];
      this.gesture = {
        kind: "pinch",
        dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        scale: this.view.scale,
        mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      };
      return;
    }
    if (this.pointers.size > 2 || this.gesture.kind !== "none") return;

    if (e.button === 1 || this.mode === "view") {
      this.gesture = { kind: "pan", last: p };
    } else if (this.pad === "direct") {
      const d = this.events.canTouch() ? this.device(p, false) : null;
      if (!d) return;
      this.gesture = { kind: "direct", last: p };
      this.events.touch(d.x, d.y, 0);
      this.events.pointer(d);
    } else {
      if (!this.cursorAt) this.showCursor(this.device(p, true));
      const timer = setTimeout(() => this.startDrag(), DRAG_HOLD_MS);
      this.gesture = {
        kind: "pad",
        start: p,
        last: p,
        at: e.timeStamp,
        moved: false,
        dragging: false,
        timer,
      };
    }
  }

  private startDrag(): void {
    const g = this.gesture;
    if (g.kind !== "pad" || g.moved || !this.cursorAt || !this.events.canTouch()) return;
    g.dragging = true;
    this.cursor.classList.add("pressed");
    this.events.touch(this.cursorAt.x, this.cursorAt.y, 0);
  }

  private move(e: PointerEvent): void {
    const p = { x: e.clientX, y: e.clientY };
    if (this.mode === "lock") return;
    if (!this.pointers.has(e.pointerId)) {
      // Hover readout for a mouse that is not pressed.
      if (e.pointerType === "mouse" && this.gesture.kind === "none" && this.pad === "direct") {
        this.events.pointer(this.device(p, false));
      }
      return;
    }
    this.pointers.set(e.pointerId, p);
    const g = this.gesture;
    switch (g.kind) {
      case "pinch": {
        const [a, b] = [...this.pointers.values()] as [Point, Point];
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        let v = zoomAt(
          this.view,
          (g.scale * dist) / g.dist,
          this.fromCentre(mid),
          this.size,
          this.aspect,
        );
        v = panBy(v, mid.x - g.mid.x, mid.y - g.mid.y, this.size, this.aspect);
        g.mid = mid;
        this.userView(v);
        break;
      }
      case "pan":
        this.userView(panBy(this.view, p.x - g.last.x, p.y - g.last.y, this.size, this.aspect));
        g.last = p;
        break;
      case "direct": {
        g.last = p;
        const d = this.device(p, true);
        if (d) this.events.pointer(d);
        if (!d || e.timeStamp - this.lastMoveSent < MOVE_INTERVAL_MS) return;
        this.lastMoveSent = e.timeStamp;
        this.events.touch(d.x, d.y, 1);
        break;
      }
      case "pad": {
        if (!g.moved && Math.hypot(p.x - g.start.x, p.y - g.start.y) > TAP_SLOP_PX) {
          g.moved = true;
          if (!g.dragging) clearTimeout(g.timer);
        }
        const coded = this.events.coded();
        const r = this.frame.getBoundingClientRect();
        if (coded && this.cursorAt && r.width > 0) {
          const k = coded.width / r.width;
          this.showCursor({
            x: Math.round(
              Math.min(coded.width - 1, Math.max(0, this.cursorAt.x + (p.x - g.last.x) * k)),
            ),
            y: Math.round(
              Math.min(coded.height - 1, Math.max(0, this.cursorAt.y + (p.y - g.last.y) * k)),
            ),
          });
        }
        g.last = p;
        if (g.dragging && this.cursorAt && e.timeStamp - this.lastMoveSent >= MOVE_INTERVAL_MS) {
          this.lastMoveSent = e.timeStamp;
          this.events.touch(this.cursorAt.x, this.cursorAt.y, 1);
        }
        break;
      }
    }
  }

  private up(e: PointerEvent): void {
    if (!this.pointers.delete(e.pointerId)) return;
    const g = this.gesture;
    if (g.kind === "pinch") {
      this.gesture = this.pointers.size ? { kind: "done" } : { kind: "none" };
      return;
    }
    if (g.kind === "done") {
      if (!this.pointers.size) this.gesture = { kind: "none" };
      return;
    }
    if (g.kind === "pad" && !g.dragging && !g.moved && e.timeStamp - g.at < TAP_MAX_MS) {
      clearTimeout(g.timer);
      this.gesture = { kind: "none" };
      if (this.cursorAt && this.events.canTouch()) {
        this.events.touch(this.cursorAt.x, this.cursorAt.y, 0);
        this.events.touch(this.cursorAt.x, this.cursorAt.y, 2);
      }
      return;
    }
    this.cancelGesture();
  }

  /** End the current gesture, releasing any touch held on the display. */
  private cancelGesture(keepPointers = false): void {
    const g = this.gesture;
    if (g.kind === "direct") {
      const d = this.device(g.last, true);
      if (d) this.events.touch(d.x, d.y, 2);
    } else if (g.kind === "pad") {
      clearTimeout(g.timer);
      if (g.dragging && this.cursorAt) this.events.touch(this.cursorAt.x, this.cursorAt.y, 2);
      this.cursor.classList.remove("pressed");
    }
    this.gesture = { kind: "none" };
    if (!keepPointers) this.pointers.clear();
  }

  private wheel(e: WheelEvent): void {
    if (this.mode === "lock") {
      e.preventDefault();
      this.events.locked();
      return;
    }
    // Plain wheel zooms in View; in Ctrl only ctrl+wheel (also a trackpad pinch) zooms.
    if (!e.ctrlKey && this.mode !== "view") return;
    e.preventDefault();
    const up = wheelPx(e.deltaY, e.deltaMode);
    const factor = Math.exp(up * (e.ctrlKey ? 0.01 : 0.002));
    this.userView(
      zoomAt(
        this.view,
        this.view.scale * factor,
        this.fromCentre({ x: e.clientX, y: e.clientY }),
        this.size,
        this.aspect,
      ),
    );
  }
}

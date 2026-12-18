/**
 * What one press of a remote key sends, and when. The same logic serves a pointer on a
 * key and a key on the keyboard: `down()` when the finger or key goes down, `up()` when it
 * comes up, `cancel()` when the press is abandoned (pointer cancel, window blur).
 *
 * - `tap`: one action on release.
 * - `repeat`: `hold_start` on press, `hold_end` on release; the relay repeats in between.
 * - `long`: the short action on a release before `LONG_PRESS_MS`; the long action once
 *   held that long. A guarded long action (Power off) then needs a further `GUARD_MS`
 *   of holding before it is sent; releasing during that time sends nothing.
 * - `guard`: nothing until held for `GUARD_MS`, then the action (MOB). An early release
 *   sends nothing.
 */

import type { ActionId, DpadDirection } from "@nos-mirror/protocol";
import type { ActionExtra } from "./client.ts";

/** Hold time that turns a tap into the long-press action. */
export const LONG_PRESS_MS = 600;
/** How long a guarded control (`guard: "hold"`) must be held before it is sent. */
export const GUARD_MS = 1000;

export type PressSpec =
  | { readonly kind: "tap"; readonly id: ActionId; readonly extra?: ActionExtra }
  | { readonly kind: "repeat"; readonly id: ActionId; readonly dir?: DpadDirection }
  | {
      readonly kind: "long";
      readonly id: ActionId;
      readonly long: ActionId;
      readonly guardLong: boolean;
    }
  | { readonly kind: "guard"; readonly id: ActionId };

/**
 * What a press looks like, for drawing it.
 * - `down`: pressed, nothing decided yet; `ms` until a long press, or 0 if there is none.
 * - `arming`: a guarded action fires in `ms` unless released.
 * - `sent`: the long or guarded action went out; release does nothing more.
 * - `idle`: released or cancelled.
 */
export type PressPhase = "idle" | "down" | "arming" | "sent";

export interface PressSink {
  action(id: ActionId, extra?: ActionExtra): void;
  holdStart(id: ActionId, dir?: DpadDirection): void;
  holdEnd(id: ActionId): void;
  phase?(phase: PressPhase, ms: number): void;
}

export class Press {
  private phase: PressPhase = "idle";
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly spec: PressSpec;
  private readonly sink: PressSink;

  constructor(spec: PressSpec, sink: PressSink) {
    this.spec = spec;
    this.sink = sink;
  }

  down(): void {
    if (this.phase !== "idle") return;
    const s = this.spec;
    switch (s.kind) {
      case "tap":
        this.set("down", 0);
        break;
      case "repeat":
        this.sink.holdStart(s.id, s.dir);
        this.set("down", 0);
        break;
      case "long":
        this.set("down", LONG_PRESS_MS);
        this.timer = setTimeout(() => this.longReached(), LONG_PRESS_MS);
        break;
      case "guard":
        this.arm(s.id);
        break;
    }
  }

  up(): void {
    if (this.phase === "idle") return;
    const s = this.spec;
    const phase = this.phase;
    this.clear();
    this.set("idle", 0);
    if (phase !== "down") return;
    if (s.kind === "tap") this.sink.action(s.id, s.extra);
    else if (s.kind === "repeat") this.sink.holdEnd(s.id);
    else if (s.kind === "long") this.sink.action(s.id);
  }

  /** Abandon the press: ends a repeat, sends nothing else. */
  cancel(): void {
    if (this.phase === "idle") return;
    this.clear();
    if (this.spec.kind === "repeat") this.sink.holdEnd(this.spec.id);
    this.set("idle", 0);
  }

  private longReached(): void {
    const s = this.spec;
    if (s.kind !== "long") return;
    if (s.guardLong) {
      this.arm(s.long);
      return;
    }
    this.timer = null;
    this.sink.action(s.long);
    this.set("sent", 0);
  }

  private arm(id: ActionId): void {
    this.set("arming", GUARD_MS);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.sink.action(id);
      this.set("sent", 0);
    }, GUARD_MS);
  }

  private clear(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private set(phase: PressPhase, ms: number): void {
    this.phase = phase;
    this.sink.phase?.(phase, ms);
  }
}

/**
 * The same press for the keyboard: a guarded action is never sent from a key. A guarded
 * long action is dropped (the key taps only); a guarded key gets no hotkey at all.
 */
export function keyboardSpec(spec: PressSpec): PressSpec | null {
  if (spec.kind === "guard") return null;
  if (spec.kind === "long" && spec.guardLong) return { kind: "tap", id: spec.id };
  return spec;
}

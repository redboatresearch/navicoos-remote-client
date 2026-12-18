/**
 * The hardware-style remote: round keys, pill keys, the rotary and the arrow pad. Every
 * control is always drawn. One the relay cannot send at all is hatched; one that cannot be
 * used right now is dimmed; either says why on hover, or on press (a short notice).
 * CSS arranges the same elements for a tall dock, a short one and the phone's bottom sheet.
 */

import type { ActionId } from "@nos-mirror/protocol";
import type { ComponentChildren } from "preact";
import { useRef, useState } from "preact/hooks";
import { KEYS, type KeyDef, LABELS, pressSpec } from "../lib/actions.ts";
import { Press, type PressPhase, type PressSpec } from "../lib/press.ts";
import { Detents, DRAG_PX_PER_DETENT, WHEEL_PX_PER_DETENT, wheelPx } from "../lib/rotary.ts";
import type { ControlState } from "../lib/status.ts";
import { control, keyboardDown, remote, showNotice } from "../store.ts";
import {
  ArrowSym,
  CancelSym,
  EnterSym,
  MarkSym,
  MenuSym,
  PagesSym,
  PowerSym,
  WaypointSym,
  WheelSym,
  ZoomInSym,
  ZoomOutSym,
} from "./keyicons.tsx";

/** How `key` presses now. A long-press action that cannot be sent leaves a plain tap. */
export function currentSpec(key: KeyDef): PressSpec {
  const spec = pressSpec(key, control);
  if (spec.kind === "long" && control(spec.long).kind !== "ready") {
    return { kind: "tap", id: spec.id };
  }
  return spec;
}

/** Tell the user why a control did nothing. */
export function explain(id: ActionId, c: ControlState): void {
  showNotice(`${LABELS[id]}: ${c.reason ?? "not available"}`);
}

function describe(key: KeyDef, spec: PressSpec, c: ControlState): string {
  const parts = [LABELS[key.id]];
  if (spec.kind === "long") {
    parts.push(`${spec.guardLong ? "hold to confirm" : "hold for"} ${LABELS[spec.long]}`);
  } else if (spec.kind === "guard") {
    parts.push("hold to confirm");
  }
  if (key.hint) parts.push(`key ${key.hint}`);
  const head = parts.join(" · ");
  const notes = [
    c.reason,
    c.reported || c.kind === "unavailable"
      ? null
      : "Not in this display's key list; it may still work",
  ].filter(Boolean);
  return notes.length ? `${head}\n${notes.join(". ")}` : head;
}

function Key({
  def,
  area,
  shape = "round",
  label,
  children,
}: {
  def: KeyDef;
  area: string;
  shape?: "round" | "pill" | "arrow" | "text";
  label?: string;
  children?: ComponentChildren;
}) {
  const c = control(def.id);
  const press = useRef<Press | null>(null);
  const [phase, setPhase] = useState<{ p: PressPhase; ms: number }>({ p: "idle", ms: 0 });
  const kbd = keyboardDown.value.has(def);
  const spec = currentSpec(def);
  const longish = spec.kind === "long" || spec.kind === "guard";
  const guarded = spec.kind === "guard" || (spec.kind === "long" && spec.guardLong);
  const classes = [
    "key",
    shape === "text" ? "key-text" : `key-${shape}`,
    `a-${area}`,
    `is-${c.kind}`,
    !c.reported && c.kind !== "unavailable" && "unreported",
    guarded && "guarded",
    longish && "has-long",
    `phase-${phase.p}`,
    kbd && "kbd-down",
  ];

  const end = (how: "up" | "cancel") => {
    const p = press.current;
    press.current = null;
    if (p) p[how]();
  };

  return (
    <button
      type="button"
      class={classes.filter(Boolean).join(" ")}
      style={{ gridArea: area, "--press-ms": `${phase.ms}ms` }}
      aria-disabled={c.kind !== "ready"}
      aria-label={label ?? LABELS[def.id]}
      title={describe(def, spec, c)}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        if (c.kind !== "ready") return explain(def.id, c);
        e.currentTarget.setPointerCapture(e.pointerId);
        end("cancel");
        const p = new Press(spec, {
          ...remote,
          phase: (p, ms) => setPhase({ p, ms }),
        });
        press.current = p;
        p.down();
      }}
      onPointerUp={() => end("up")}
      onPointerCancel={() => end("cancel")}
      onLostPointerCapture={() => end("cancel")}
      onClick={(e) => {
        // Space on a focused key (Enter is the Enter hotkey). Never a guarded action.
        if (e.detail !== 0 || c.kind !== "ready") return;
        if (spec.kind === "tap") remote.action(spec.id, spec.extra);
        else if (spec.kind === "long") remote.action(spec.id);
      }}
    >
      <span class="key-face">{children ?? label}</span>
      {def.hint && <kbd class="hint">{def.hint}</kbd>}
    </button>
  );
}

const DEG_PER_DETENT = 15;

/** The dial's 24 ticks, a long one every 90°. They never change, so they are built once. */
const TICKS = (
  <svg class="rotary-ticks" viewBox="0 0 100 100" aria-hidden="true">
    {Array.from({ length: 24 }, (_, i) => {
      const a = (i * 15 * Math.PI) / 180;
      const r1 = i % 6 === 0 ? 40 : 43;
      return (
        <line
          key={i}
          x1={50 + r1 * Math.sin(a)}
          y1={50 - r1 * Math.cos(a)}
          x2={50 + 48 * Math.sin(a)}
          y2={50 - 48 * Math.cos(a)}
        />
      );
    })}
  </svg>
);

function Rotary() {
  const c = control("rotary_step");
  const [angle, setAngle] = useState(0);
  const drag = useRef<{ y: number; d: Detents } | null>(null);
  const wheel = useRef(new Detents(WHEEL_PX_PER_DETENT));

  const step = (n: number) => {
    if (n === 0) return;
    remote.action("rotary_step", { delta: n });
    setAngle((a) => a + n * DEG_PER_DETENT);
  };

  return (
    <div
      class={`rotary is-${c.kind}`}
      style={{ gridArea: "rot" }}
      role="slider"
      tabIndex={-1}
      aria-label="Rotary knob: drag up or down"
      aria-valuenow={angle / DEG_PER_DETENT}
      aria-disabled={c.kind !== "ready"}
      aria-valuetext={c.kind === "ready" ? "Drag to turn" : (c.reason ?? "")}
      title={`Rotary · drag up/down or scroll · keys [ ]${c.reason ? `\n${c.reason}` : ""}`}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        if (c.kind !== "ready") return explain("rotary_step", c);
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { y: e.clientY, d: new Detents(DRAG_PX_PER_DETENT) };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const n = d.d.add(d.y - e.clientY);
        d.y = e.clientY;
        step(n);
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
      onWheel={(e) => {
        e.preventDefault();
        if (c.kind !== "ready") return explain("rotary_step", c);
        step(wheel.current.add(wheelPx(e.deltaY, e.deltaMode)));
      }}
    >
      {TICKS}
      <div class="knob" style={{ transform: `rotate(${angle}deg)` }}>
        <span class="pip" />
      </div>
      <span class="rotary-label">
        <span class="rotary-name">Rotary</span>
        <span class="rotary-help">drag ↕</span>
      </span>
      <kbd class="hint rotary-hint">[ ]</kbd>
    </div>
  );
}

function Dpad() {
  const c = control("dpad_move");
  return (
    <div class={`dpad is-${c.kind}`} style={{ gridArea: "dpad" }}>
      <Key def={KEYS.up} area="up" shape="arrow" label="Up">
        <ArrowSym />
      </Key>
      <Key def={KEYS.left} area="left" shape="arrow" label="Left">
        <ArrowSym />
      </Key>
      <Key def={KEYS.right} area="right" shape="arrow" label="Right">
        <ArrowSym />
      </Key>
      <Key def={KEYS.down} area="down" shape="arrow" label="Down">
        <ArrowSym />
      </Key>
      <kbd class="hint dpad-hint">← →</kbd>
    </div>
  );
}

export function Remote() {
  return (
    <div class="hw">
      <Key def={KEYS.page} area="page">
        <PagesSym />
      </Key>
      <Key def={KEYS.wheelkey} area="wheel">
        <WheelSym />
      </Key>
      <Key def={KEYS.menu} area="menu">
        <MenuSym />
      </Key>
      <Key def={KEYS.win} area="win" shape="text" label="WIN" />
      <Rotary />
      <Key def={KEYS.enter} area="enter">
        <EnterSym />
      </Key>
      <Key def={KEYS.cancel} area="cancel">
        <CancelSym />
      </Key>
      <Dpad />
      <Key def={KEYS.zoom_out} area="zout">
        <ZoomOutSym />
      </Key>
      <Key def={KEYS.zoom_in} area="zin">
        <ZoomInSym />
      </Key>
      <Key def={KEYS.mark} area="mark">
        <MarkSym />
      </Key>
      <Key def={KEYS.waypoint} area="wpt">
        <WaypointSym />
      </Key>
      <Key def={KEYS.power} area="power">
        <PowerSym />
      </Key>
      <Key def={KEYS.mob} area="mob" shape="pill" label="MOB" />
      <Key def={KEYS.goto} area="goto" shape="text" label="GOTO" />
    </div>
  );
}

/**
 * Where the remote sits: docked right, docked bottom, or floating over the stage. Its
 * header holds the dock/float and hide buttons and nothing else; the connection state is
 * in the bar. Phone portrait has no header: the bar's Remote button, right above the
 * sheet, hides it.
 * The contents are whatever remote is passed as children. Floating, it can be dragged by
 * its header and stays inside the app.
 */

import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { type Placement, setOpen } from "../lib/layout.ts";
import { layout, mode, regime, remoteBox } from "../store.ts";
import { CloseIcon, DockIcon, FloatIcon } from "./icons.tsx";

export function RemoteSlot({
  placement,
  children,
}: {
  placement: Placement;
  children: ComponentChildren;
}) {
  const ref = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  /** Floating position from the shell's top-left; null until dragged (then CSS places it). */
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const r = regime.value;
  const locked = mode.value === "lock";
  const floating = placement === "float";

  // Docked below, the arrangement is the one that fits this box best (see lib/layout.ts).
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const ro = new ResizeObserver(() => {
      remoteBox.value = { width: body.clientWidth, height: body.clientHeight };
    });
    ro.observe(body);
    return () => {
      ro.disconnect();
      remoteBox.value = null;
    };
  }, []);

  const moveTo = (clientX: number, clientY: number) => {
    const el = ref.current;
    const parent = el?.offsetParent as HTMLElement | null;
    if (!el || !parent || !drag.current) return;
    const p = parent.getBoundingClientRect();
    const x = Math.min(p.width - el.offsetWidth, Math.max(0, clientX - p.left - drag.current.dx));
    const y = Math.min(p.height - el.offsetHeight, Math.max(0, clientY - p.top - drag.current.dy));
    setPos({ x, y });
  };

  return (
    <aside
      ref={ref}
      class="remote"
      data-placement={placement}
      inert={locked}
      style={floating && pos ? { left: `${pos.x}px`, top: `${pos.y}px`, right: "auto" } : undefined}
    >
      {placement !== "bottom" && (
        <header
          class="remote-head"
          onPointerDown={(e) => {
            if (!floating || (e.target as HTMLElement).closest("button")) return;
            const box = ref.current?.getBoundingClientRect();
            if (!box) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { dx: e.clientX - box.left, dy: e.clientY - box.top };
          }}
          onPointerMove={(e) => drag.current && moveTo(e.clientX, e.clientY)}
          onPointerUp={() => {
            drag.current = null;
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
        >
          <button
            type="button"
            class="icon-btn"
            title={floating ? "Dock beside the display" : "Float over the display"}
            aria-label={floating ? "Dock" : "Float"}
            onClick={() => {
              layout.value = { ...layout.value, float: !floating };
              setPos(null);
            }}
          >
            {floating ? <DockIcon /> : <FloatIcon />}
          </button>
          <button
            type="button"
            class="icon-btn"
            title="Hide the remote"
            aria-label="Hide the remote"
            onClick={() => {
              layout.value = setOpen(layout.value, r, false);
            }}
          >
            <CloseIcon />
          </button>
        </header>
      )}
      <div class="remote-body" ref={bodyRef}>
        {children}
      </div>
    </aside>
  );
}

/**
 * The status bar, in two groups. Status: connection state, x,y readout, local zoom.
 * Controls: Lock/View/Ctrl, the direct/trackpad switch, then the tools (Fill, the remote
 * toggle, full screen where the browser has it). CSS places the groups per regime: one row
 * on desktop and tablet, status over controls on phone portrait, a rail on the right in
 * phone landscape.
 */

import { useRef, useState } from "preact/hooks";
import { fullscreenSupported, toggleFullscreen } from "../lib/fullscreen.ts";
import { isOpen, setOpen } from "../lib/layout.ts";
import type { Mode } from "../lib/stage.ts";
import {
  filled,
  fullscreen,
  layout,
  mode,
  pad,
  pointerText,
  regime,
  status,
  zoomText,
} from "../store.ts";
import {
  EyeIcon,
  FillIcon,
  FullscreenExitIcon,
  FullscreenIcon,
  LockIcon,
  PointerIcon,
  RemoteIcon,
} from "./icons.tsx";
import { stageInput } from "./Stage.tsx";

const UNLOCK_MS = 800;

/** Decided once: a browser does not gain or lose the Fullscreen API while the page is open. */
const canFullscreen = fullscreenSupported(document);

/** The mode to return to when unlocking. */
let lastUnlocked: Exclude<Mode, "lock"> = "view";

function setMode(m: Mode): void {
  const now = mode.peek();
  if (m === "lock" && now !== "lock") lastUnlocked = now;
  mode.value = m;
}

function UnlockButton() {
  const [holding, setHolding] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
  };
  return (
    <button
      type="button"
      class={`unlock ${holding ? "holding" : ""}`}
      style={{ "--hold-ms": `${UNLOCK_MS}ms` }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        setHolding(true);
        timer.current = setTimeout(() => {
          stop();
          setMode(lastUnlocked);
        }, UNLOCK_MS);
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
    >
      <LockIcon />
      <span>Hold to unlock</span>
    </button>
  );
}

export function Bar() {
  const s = status.value;
  const m = mode.value;
  const r = regime.value;
  const open = isOpen(layout.value, r);

  return (
    <div class="bar">
      <div class="bar-status">
        <div class={`conn tone-${s.tone}`} title={s.detail ?? s.label}>
          <span class="dot" />
          <span class="conn-label">{s.label}</span>
          {s.detail && <span class="conn-detail">{s.detail}</span>}
        </div>
        <div class="readout" title="Display coordinates under the pointer">
          {pointerText}
        </div>
        <button
          type="button"
          class="zoom-level"
          title="Local zoom. Click to show the whole display."
          disabled={m === "lock"}
          onClick={() => stageInput.current?.reset()}
        >
          {zoomText}
        </button>
      </div>

      <div class="bar-controls">
        {m === "lock" ? (
          <UnlockButton />
        ) : (
          <fieldset class="modes" aria-label="Interaction">
            <button type="button" aria-pressed="false" onClick={() => setMode("lock")}>
              <LockIcon />
              <span>Lock</span>
            </button>
            <button type="button" aria-pressed={m === "view"} onClick={() => setMode("view")}>
              <EyeIcon />
              <span>View</span>
            </button>
            <button type="button" aria-pressed={m === "ctrl"} onClick={() => setMode("ctrl")}>
              <PointerIcon />
              <span>Ctrl</span>
            </button>
          </fieldset>
        )}

        {m === "ctrl" && (
          <button
            type="button"
            class="pad-toggle"
            title="Touch mode: direct taps where you touch; pad moves a cursor like a trackpad"
            onClick={() => {
              pad.value = pad.value === "direct" ? "trackpad" : "direct";
            }}
          >
            {pad.value === "direct" ? "Direct" : "Pad"}
          </button>
        )}

        <div class="tools">
          <button
            type="button"
            class="tool"
            aria-pressed={filled.value}
            disabled={m === "lock"}
            title="Fill the stage with the display (crops the edges)"
            aria-label="Fill"
            onClick={() =>
              filled.value ? stageInput.current?.reset() : stageInput.current?.fill()
            }
          >
            <FillIcon />
            <span>Fill</span>
          </button>
          <button
            type="button"
            class="tool"
            aria-pressed={open}
            disabled={m === "lock"}
            title={open ? "Hide the remote" : "Show the remote"}
            aria-label="Remote"
            onClick={() => {
              layout.value = setOpen(layout.value, r, !open);
            }}
          >
            <RemoteIcon />
            <span>Remote</span>
          </button>
          {canFullscreen && (
            <button
              type="button"
              class="tool"
              aria-pressed={fullscreen.value}
              title={fullscreen.value ? "Leave full screen" : "Full screen"}
              aria-label="Full screen"
              onClick={() => toggleFullscreen(document)}
            >
              {fullscreen.value ? <FullscreenExitIcon /> : <FullscreenIcon />}
              <span>Full</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

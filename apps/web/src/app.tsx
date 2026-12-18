/**
 * One DOM tree for every screen: a host element sized to the window, and inside it a grid
 * of stage, bar and remote. The regime comes from the host's size, so the layout follows
 * the space the app has. CSS places the parts from the data attributes on `.shell`; the
 * remote's arrangement and its size in units (--W, --H) are decided here, once, and both the
 * dock and the remote read them.
 */

import { effect } from "@preact/signals";
import { useEffect, useRef } from "preact/hooks";
import { Bar } from "./components/Bar.tsx";
import { currentSpec, explain, Remote } from "./components/Remote.tsx";
import { RemoteSlot } from "./components/RemoteSlot.tsx";
import { Stage } from "./components/Stage.tsx";
import { hotkeyFor, isTyping, type KeyDef } from "./lib/actions.ts";
import { ARRANGEMENTS, arrangement, classifyRegime, isOpen, placement } from "./lib/layout.ts";
import { keyboardSpec, Press, type PressSpec } from "./lib/press.ts";
import { ScreenWake } from "./lib/wakelock.ts";
import {
  aspect,
  client,
  coarse,
  control,
  fullscreen,
  hostSize,
  keyboardDown,
  layout,
  mode,
  regime,
  remote,
  remoteBox,
  showNotice,
  video,
} from "./store.ts";

/** Hotkeys held down now, by `KeyboardEvent.code`, so auto-repeat and keyup find them. */
const heldKeys = new Map<string, { press: Press; key: KeyDef | null }>();

function setKeyboardDown(): void {
  const keys = [...heldKeys.values()].flatMap((h) => (h.key ? [h.key] : []));
  keyboardDown.value = new Set(keys);
}

/**
 * Hotkeys. Ignored in Lock, while typing in a field, and with Ctrl,
 * Cmd or Alt held. Auto-repeat is ignored: a held key is one press, and the relay does
 * any repeating. Guarded actions (MOB, Power off) are never sent from the keyboard.
 */
function onKeyDown(e: KeyboardEvent): void {
  if (e.defaultPrevented || isTyping(e.target) || mode.peek() === "lock") return;
  const hotkey = hotkeyFor(e);
  if (!hotkey) return;
  e.preventDefault();
  if (e.repeat || heldKeys.has(e.code)) return;
  if ("text" in hotkey) {
    const c = control("text_input");
    if (c.kind !== "ready") explain("text_input", c);
    else showNotice("Text entry is not in this version of the remote");
    return;
  }
  let spec: PressSpec | null;
  let key: KeyDef | null = null;
  if ("rotary" in hotkey) {
    spec = { kind: "tap", id: "rotary_step", extra: { delta: hotkey.rotary } };
  } else {
    key = hotkey.key;
    spec = keyboardSpec(currentSpec(key));
  }
  if (!spec) return;
  const c = control(spec.id);
  if (c.kind !== "ready") {
    explain(spec.id, c);
    return;
  }
  const press = new Press(spec, remote);
  heldKeys.set(e.code, { press, key });
  setKeyboardDown();
  press.down();
}

function onKeyUp(e: KeyboardEvent): void {
  const held = heldKeys.get(e.code);
  if (!held) return;
  heldKeys.delete(e.code);
  setKeyboardDown();
  e.preventDefault();
  held.press.up();
}

/** Drop every held hotkey without sending its tap; ends any repeat. */
function releaseAllKeys(): void {
  for (const h of heldKeys.values()) h.press.cancel();
  heldKeys.clear();
  setKeyboardDown();
}

export function App() {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const ro = new ResizeObserver(() => {
      if (host.clientWidth > 0 && host.clientHeight > 0) {
        hostSize.value = { width: host.clientWidth, height: host.clientHeight };
        regime.value = classifyRegime(host.clientWidth, host.clientHeight);
      }
    });
    ro.observe(host);
    const pointer = matchMedia("(pointer: coarse)");
    const pointerChange = () => {
      coarse.value = pointer.matches;
    };
    pointerChange();
    pointer.addEventListener("change", pointerChange);
    // A held key must not keep repeating once the window loses focus.
    const blur = () => {
      releaseAllKeys();
      client.endAllHolds();
    };
    window.addEventListener("blur", blur);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    // Keep the screen on while the display's picture is playing and the page is shown.
    const wake = new ScreenWake({
      wakeLock: navigator.wakeLock,
      visible: () => document.visibilityState === "visible",
    });
    const stopWake = effect(() => wake.set(video.value));
    const visibility = () => wake.visibilityChanged();
    document.addEventListener("visibilitychange", visibility);
    const fsChange = () => {
      fullscreen.value = document.fullscreenElement !== null;
    };
    document.addEventListener("fullscreenchange", fsChange);

    return () => {
      ro.disconnect();
      pointer.removeEventListener("change", pointerChange);
      stopWake();
      wake.set(false);
      document.removeEventListener("visibilitychange", visibility);
      document.removeEventListener("fullscreenchange", fsChange);
      window.removeEventListener("blur", blur);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      releaseAllKeys();
    };
  }, []);

  const r = regime.value;
  const open = isOpen(layout.value, r);
  const place = placement(layout.value, r);
  const arr = arrangement(place, hostSize.value, coarse.value, remoteBox.value);

  return (
    <div class="host" ref={hostRef}>
      <div
        class="shell"
        data-regime={r}
        data-remote={open ? place : "closed"}
        data-arrangement={arr}
        data-mode={mode.value}
        style={{
          "--aspect": String(aspect.value),
          "--W": String(ARRANGEMENTS[arr].w),
          "--H": String(ARRANGEMENTS[arr].h),
        }}
      >
        <Stage />
        <Bar />
        {open && (
          <RemoteSlot placement={place}>
            <Remote />
          </RemoteSlot>
        )}
      </div>
    </div>
  );
}

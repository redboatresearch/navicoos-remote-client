/** Names of the actions, how each remote key presses, and the keyboard hotkeys. */

import { type ActionId, type DpadDirection, GUARDED_ACTIONS } from "@nos-mirror/protocol";
import type { PressSpec } from "./press.ts";

export const LABELS: Readonly<Record<ActionId, string>> = {
  page: "Pages",
  menu: "Menu",
  zoom_in: "Zoom in",
  zoom_out: "Zoom out",
  system_controls: "Power",
  power_off: "Power off",
  waypoint: "Waypoint",
  enter: "Enter",
  cancel: "Cancel",
  mob_trigger: "MOB",
  goto: "Goto",
  goto_direct: "Goto direct",
  mark: "Mark",
  wheelkey: "WheelKey",
  wheelkey_alt: "WheelKey (long)",
  touch: "Touch",
  rotary_step: "Rotary",
  dpad_move: "Arrows",
  win_cycle: "WIN",
  win_maximize: "WIN maximize",
  text_input: "Text",
};

/**
 * Guarded even if the session leaves `guard` out, so a relay that forgets it cannot turn
 * MOB or Power off into a single tap. The session can add guards, not remove these.
 */
export const ALWAYS_GUARDED: ReadonlySet<ActionId> = new Set(GUARDED_ACTIONS);

/** One key on the remote. `long` is the action a long press sends instead of `id`. */
export interface KeyDef {
  readonly id: ActionId;
  readonly long?: ActionId;
  readonly dir?: DpadDirection;
  /** Hint shown on the key; the key itself is in `HOTKEYS`. */
  readonly hint?: string;
}

export const KEYS = {
  page: { id: "page", hint: "Esc" },
  menu: { id: "menu", hint: "M" },
  wheelkey: { id: "wheelkey", long: "wheelkey_alt", hint: "W" },
  win: { id: "win_cycle", long: "win_maximize", hint: "I" },
  enter: { id: "enter", hint: "↵" },
  cancel: { id: "cancel", hint: "C" },
  zoom_out: { id: "zoom_out", hint: "−" },
  zoom_in: { id: "zoom_in", hint: "+" },
  mark: { id: "mark", hint: "A" },
  waypoint: { id: "waypoint" },
  power: { id: "system_controls", long: "power_off", hint: "P" },
  mob: { id: "mob_trigger" },
  goto: { id: "goto", long: "goto_direct", hint: "G" },
  up: { id: "dpad_move", dir: "up", hint: "↑" },
  down: { id: "dpad_move", dir: "down", hint: "↓" },
  left: { id: "dpad_move", dir: "left", hint: "←" },
  right: { id: "dpad_move", dir: "right", hint: "→" },
} as const satisfies Record<string, KeyDef>;

/** What the session says about an action that decides how its key presses. */
export interface ActionFacts {
  readonly guarded: boolean;
  /** Held, the relay repeats it (`hold_start`/`hold_end`). */
  readonly repeats: boolean;
}

/** How a key presses, given what the session says about each action. */
export function pressSpec(key: KeyDef, facts: (id: ActionId) => ActionFacts): PressSpec {
  const isGuarded = (id: ActionId) => facts(id).guarded || ALWAYS_GUARDED.has(id);
  if (key.long) return { kind: "long", id: key.id, long: key.long, guardLong: isGuarded(key.long) };
  if (isGuarded(key.id)) return { kind: "guard", id: key.id };
  const dir = key.dir ? { dir: key.dir } : {};
  if (facts(key.id).repeats) return { kind: "repeat", id: key.id, ...dir };
  return key.dir ? { kind: "tap", id: key.id, extra: dir } : { kind: "tap", id: key.id };
}

/** What a hotkey does. MOB has none; Power's hotkey only ever taps (see `keyboardSpec`). */
export type Hotkey =
  { readonly key: KeyDef } | { readonly rotary: 1 | -1 } | { readonly text: true };

/** By `KeyboardEvent.key`, letters lower-cased. */
export const HOTKEYS: Readonly<Record<string, Hotkey>> = {
  Escape: { key: KEYS.page },
  m: { key: KEYS.menu },
  w: { key: KEYS.wheelkey },
  i: { key: KEYS.win },
  Enter: { key: KEYS.enter },
  c: { key: KEYS.cancel },
  "-": { key: KEYS.zoom_out },
  _: { key: KEYS.zoom_out },
  "+": { key: KEYS.zoom_in },
  "=": { key: KEYS.zoom_in },
  a: { key: KEYS.mark },
  p: { key: KEYS.power },
  g: { key: KEYS.goto },
  ArrowUp: { key: KEYS.up },
  ArrowDown: { key: KEYS.down },
  ArrowLeft: { key: KEYS.left },
  ArrowRight: { key: KEYS.right },
  "[": { rotary: -1 },
  "]": { rotary: 1 },
  "/": { text: true },
};

export interface KeyEventLike {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
}

/** The hotkey for a key event, or null. Chords with Ctrl, Cmd or Alt stay with the browser. */
export function hotkeyFor(e: KeyEventLike): Hotkey | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  return HOTKEYS[k] ?? null;
}

/** True when keys typed at `target` belong to it: text fields and editable content. */
export function isTyping(target: EventTarget | null): boolean {
  const el = target as { tagName?: string; isContentEditable?: boolean; type?: string } | null;
  if (!el?.tagName) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName.toUpperCase();
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag !== "INPUT") return false;
  return !["button", "checkbox", "radio", "range", "submit", "reset"].includes(el.type ?? "text");
}

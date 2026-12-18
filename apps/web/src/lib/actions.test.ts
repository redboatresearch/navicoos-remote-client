import { describe, expect, test } from "vitest";
import { HOTKEYS, hotkeyFor, isTyping, KEYS, pressSpec } from "./actions.ts";
import { keyboardSpec } from "./press.ts";

const ev = (
  key: string,
  mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean }> = {},
) => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...mods,
});
const never = () => ({ guarded: false, repeats: false });
const repeating = () => ({ guarded: false, repeats: true });

describe("pressSpec", () => {
  test("keys the session says repeat hold, with their direction", () => {
    expect(pressSpec(KEYS.left, repeating)).toEqual({
      kind: "repeat",
      id: "dpad_move",
      dir: "left",
    });
    expect(pressSpec(KEYS.zoom_in, repeating)).toEqual({ kind: "repeat", id: "zoom_in" });
  });
  test("without the session's repeats, the same keys tap, keeping the direction", () => {
    expect(pressSpec(KEYS.zoom_in, never)).toEqual({ kind: "tap", id: "zoom_in" });
    expect(pressSpec(KEYS.left, never)).toEqual({
      kind: "tap",
      id: "dpad_move",
      extra: { dir: "left" },
    });
  });
  test("MOB and Power off are guarded even when the session omits the guard", () => {
    expect(pressSpec(KEYS.mob, never)).toEqual({ kind: "guard", id: "mob_trigger" });
    expect(pressSpec(KEYS.power, never)).toEqual({
      kind: "long",
      id: "system_controls",
      long: "power_off",
      guardLong: true,
    });
  });
  test("a session guard wins over repeating", () => {
    expect(pressSpec(KEYS.zoom_in, () => ({ guarded: true, repeats: true }))).toEqual({
      kind: "guard",
      id: "zoom_in",
    });
  });
  test("the session can guard other actions", () => {
    const menuGuarded = (id: string) => ({ guarded: id === "menu", repeats: false });
    expect(pressSpec(KEYS.menu, menuGuarded)).toEqual({ kind: "guard", id: "menu" });
    expect(pressSpec(KEYS.menu, never)).toEqual({ kind: "tap", id: "menu" });
  });
});

describe("hotkeys", () => {
  test("letters match in either case; chords with Ctrl, Cmd or Alt do not", () => {
    expect(hotkeyFor(ev("M"))).toEqual({ key: KEYS.menu });
    expect(hotkeyFor(ev("m"))).toEqual({ key: KEYS.menu });
    expect(hotkeyFor(ev("m", { ctrlKey: true }))).toBeNull();
    expect(hotkeyFor(ev("=", { metaKey: true }))).toBeNull();
    expect(hotkeyFor(ev("c", { altKey: true }))).toBeNull();
    expect(hotkeyFor(ev("q"))).toBeNull();
  });
  test("brief §5 keys", () => {
    expect(hotkeyFor(ev("Escape"))).toEqual({ key: KEYS.page });
    expect(hotkeyFor(ev("Enter"))).toEqual({ key: KEYS.enter });
    expect(hotkeyFor(ev("+"))).toEqual({ key: KEYS.zoom_in });
    expect(hotkeyFor(ev("-"))).toEqual({ key: KEYS.zoom_out });
    expect(hotkeyFor(ev("ArrowDown"))).toEqual({ key: KEYS.down });
    expect(hotkeyFor(ev("]"))).toEqual({ rotary: 1 });
    expect(hotkeyFor(ev("["))).toEqual({ rotary: -1 });
  });
  test("no hotkey can send a guarded action", () => {
    for (const h of Object.values(HOTKEYS)) {
      if (!("key" in h)) continue;
      const spec = keyboardSpec(pressSpec(h.key, () => ({ guarded: true, repeats: true })));
      if (!spec) continue;
      const sends = spec.kind === "long" ? [spec.id, spec.long] : [spec.id];
      expect(sends).not.toContain("mob_trigger");
      expect(sends).not.toContain("power_off");
    }
    expect(Object.values(HOTKEYS).some((h) => "key" in h && h.key === KEYS.mob)).toBe(false);
  });
});

test("isTyping: text fields and editable content only", () => {
  expect(isTyping(null)).toBe(false);
  expect(isTyping({ tagName: "BUTTON" } as unknown as EventTarget)).toBe(false);
  expect(isTyping({ tagName: "INPUT", type: "text" } as unknown as EventTarget)).toBe(true);
  expect(isTyping({ tagName: "INPUT", type: "checkbox" } as unknown as EventTarget)).toBe(false);
  expect(isTyping({ tagName: "TEXTAREA" } as unknown as EventTarget)).toBe(true);
  expect(isTyping({ tagName: "DIV", isContentEditable: true } as unknown as EventTarget)).toBe(
    true,
  );
});

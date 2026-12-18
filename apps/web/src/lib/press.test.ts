import type { ActionId } from "@nos-mirror/protocol";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { GUARD_MS, keyboardSpec, LONG_PRESS_MS, Press, type PressSpec } from "./press.ts";

function setup(spec: PressSpec) {
  const log: string[] = [];
  const phases: string[] = [];
  const press = new Press(spec, {
    action: (id: ActionId, extra) =>
      log.push(extra ? `action ${id} ${JSON.stringify(extra)}` : `action ${id}`),
    holdStart: (id, dir) => log.push(dir ? `hold_start ${id} ${dir}` : `hold_start ${id}`),
    holdEnd: (id) => log.push(`hold_end ${id}`),
    phase: (p, ms) => phases.push(`${p} ${ms}`),
  });
  return { press, log, phases };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("tap", () => {
  test("sends once on release, with its extra", () => {
    const { press, log } = setup({ kind: "tap", id: "rotary_step", extra: { delta: 1 } });
    press.down();
    expect(log).toEqual([]);
    press.up();
    expect(log).toEqual(['action rotary_step {"delta":1}']);
  });
  test("a second down while pressed (auto-repeat) is ignored", () => {
    const { press, log } = setup({ kind: "tap", id: "menu" });
    press.down();
    press.down();
    press.up();
    press.up();
    expect(log).toEqual(["action menu"]);
  });
  test("cancel sends nothing", () => {
    const { press, log } = setup({ kind: "tap", id: "menu" });
    press.down();
    press.cancel();
    press.up();
    expect(log).toEqual([]);
  });
});

describe("repeat", () => {
  test("hold_start on press, hold_end on release", () => {
    const { press, log } = setup({ kind: "repeat", id: "dpad_move", dir: "left" });
    press.down();
    press.down();
    vi.advanceTimersByTime(5000);
    press.up();
    expect(log).toEqual(["hold_start dpad_move left", "hold_end dpad_move"]);
  });
  test("cancel ends the hold", () => {
    const { press, log } = setup({ kind: "repeat", id: "zoom_in" });
    press.down();
    press.cancel();
    expect(log).toEqual(["hold_start zoom_in", "hold_end zoom_in"]);
  });
});

describe("long", () => {
  const goto: PressSpec = { kind: "long", id: "goto", long: "goto_direct", guardLong: false };
  test("a short press sends the short action on release", () => {
    const { press, log } = setup(goto);
    press.down();
    vi.advanceTimersByTime(LONG_PRESS_MS - 1);
    press.up();
    vi.advanceTimersByTime(5000);
    expect(log).toEqual(["action goto"]);
  });
  test("held, it sends the long action at the threshold and nothing on release", () => {
    const { press, log, phases } = setup(goto);
    press.down();
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(log).toEqual(["action goto_direct"]);
    press.up();
    expect(log).toEqual(["action goto_direct"]);
    expect(phases).toEqual([`down ${LONG_PRESS_MS}`, "sent 0", "idle 0"]);
  });

  const power: PressSpec = {
    kind: "long",
    id: "system_controls",
    long: "power_off",
    guardLong: true,
  };
  test("guarded long: a tap still sends the short action", () => {
    const { press, log } = setup(power);
    press.down();
    vi.advanceTimersByTime(100);
    press.up();
    expect(log).toEqual(["action system_controls"]);
  });
  test("guarded long: released while arming sends nothing", () => {
    const { press, log, phases } = setup(power);
    press.down();
    vi.advanceTimersByTime(LONG_PRESS_MS + GUARD_MS - 1);
    press.up();
    vi.advanceTimersByTime(5000);
    expect(log).toEqual([]);
    expect(phases).toEqual([`down ${LONG_PRESS_MS}`, `arming ${GUARD_MS}`, "idle 0"]);
  });
  test("guarded long: held through the guard sends the long action once", () => {
    const { press, log } = setup(power);
    press.down();
    vi.advanceTimersByTime(LONG_PRESS_MS + GUARD_MS);
    press.up();
    expect(log).toEqual(["action power_off"]);
  });
});

describe("guard", () => {
  test("released early: nothing is sent", () => {
    const { press, log, phases } = setup({ kind: "guard", id: "mob_trigger" });
    press.down();
    vi.advanceTimersByTime(GUARD_MS - 1);
    press.up();
    vi.advanceTimersByTime(5000);
    expect(log).toEqual([]);
    expect(phases).toEqual([`arming ${GUARD_MS}`, "idle 0"]);
  });
  test("held: sent once when the guard completes", () => {
    const { press, log } = setup({ kind: "guard", id: "mob_trigger" });
    press.down();
    vi.advanceTimersByTime(GUARD_MS);
    expect(log).toEqual(["action mob_trigger"]);
    vi.advanceTimersByTime(5000);
    press.up();
    expect(log).toEqual(["action mob_trigger"]);
  });
  test("cancelled while arming: nothing is sent", () => {
    const { press, log } = setup({ kind: "guard", id: "mob_trigger" });
    press.down();
    vi.advanceTimersByTime(GUARD_MS / 2);
    press.cancel();
    vi.advanceTimersByTime(GUARD_MS);
    expect(log).toEqual([]);
  });
});

describe("keyboardSpec", () => {
  test("never lets a key send a guarded action", () => {
    expect(keyboardSpec({ kind: "guard", id: "mob_trigger" })).toBeNull();
    expect(
      keyboardSpec({ kind: "long", id: "system_controls", long: "power_off", guardLong: true }),
    ).toEqual({ kind: "tap", id: "system_controls" });
  });
  test("leaves everything else alone", () => {
    const spec: PressSpec = { kind: "long", id: "goto", long: "goto_direct", guardLong: false };
    expect(keyboardSpec(spec)).toBe(spec);
  });
});

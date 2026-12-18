import {
  ACTION_IDS,
  type ActionId,
  type ActionState,
  type SessionMessage,
} from "@nos-mirror/protocol";
import { describe, expect, test } from "vitest";
import { connectionStatus, controlState } from "./status.ts";

/** A session whose action table the tests can edit. */
type TestSession = Omit<SessionMessage, "actions"> & { actions: Record<ActionId, ActionState> };

function session(
  over: Partial<SessionMessage> = {},
  mfd: Partial<SessionMessage["mfd"]> = {},
): TestSession {
  const actions = Object.fromEntries(
    ACTION_IDS.map((id): [ActionId, ActionState] => [
      id,
      { via: "tcp6633", reported: true, available: true },
    ]),
  ) as Record<ActionId, ActionState>;
  return {
    type: "session",
    relay: "connected",
    mfd: {
      model: "",
      friendlyName: "",
      codedWidth: 1280,
      codedHeight: 720,
      locked: false,
      touchDisabled: false,
      transports: ["tcp6633"],
      ...mfd,
    },
    ...over,
    actions,
  };
}

describe("connectionStatus", () => {
  test("socket connecting and retrying say so", () => {
    expect(connectionStatus("connecting", null, false).label).toBe("Connecting");
    expect(connectionStatus("retrying", null, true).tone).toBe("down");
  });
  test("video with no session says controls are not available, not reconnecting", () => {
    const s = connectionStatus("open", null, true);
    expect(s.label).toBe("Video only");
    expect(s.detail).toMatch(/Controls are not available/);
  });
  test("open with no video and no session is waiting", () => {
    expect(connectionStatus("open", null, false).tone).toBe("wait");
  });
  test("authorizing asks for Allow on the display", () => {
    expect(connectionStatus("open", session({ relay: "authorizing" }), true).detail).toMatch(
      /Allow/,
    );
  });
  test("video-only says controls are unavailable", () => {
    expect(connectionStatus("open", session({ relay: "video-only" }), true).label).toBe(
      "Video only",
    );
  });
  test("connected is normal, with no message", () => {
    expect(connectionStatus("open", session(), true)).toEqual({
      tone: "ok",
      label: "Connected",
      detail: null,
    });
  });
  test("a locked display is reported, naming the keys that still work", () => {
    const s = session({}, { locked: true });
    for (const id of ACTION_IDS) {
      if (id !== "page")
        s.actions[id] = { ...s.actions[id], available: false, reason: "mfd_locked" };
    }
    expect(connectionStatus("open", s, true)).toEqual({
      tone: "warn",
      label: "Display locked",
      detail: "The display is locked. Pages still works.",
    });
    s.actions.system_controls = { via: "tcp6633", reported: true, available: true };
    s.actions.mob_trigger = { via: "tcp6633", reported: true, available: true };
    expect(connectionStatus("open", s, true).detail).toBe(
      "The display is locked. Pages, Power and MOB still work.",
    );
    s.actions.mob_trigger = {
      via: "tcp6633",
      reported: true,
      available: false,
      reason: "mfd_locked",
    };
    expect(connectionStatus("open", s, true).detail).toBe(
      "The display is locked. Pages and Power still work.",
    );
  });
  test("a locked display with no keys left says nothing works", () => {
    const s = session({}, { locked: true });
    for (const id of ACTION_IDS) {
      s.actions[id] = { ...s.actions[id], available: false, reason: "mfd_locked" };
    }
    expect(connectionStatus("open", s, true).detail).toBe(
      "The display is locked. Nothing works until it is unlocked.",
    );
  });
});

describe("controlState", () => {
  test("disabled without a socket or a session", () => {
    expect(controlState("retrying", null, "menu").kind).toBe("disabled");
    expect(controlState("open", null, "menu").kind).toBe("disabled");
  });
  test("available is ready, carrying reported, guard and repeats", () => {
    const s = session();
    s.actions.waypoint = { via: "tcp6633", reported: false, available: true };
    s.actions.power_off = { via: "tcp6633", reported: true, available: true, guard: "hold" };
    s.actions.zoom_in = { via: "tcp6633", reported: true, available: true, repeats: true };
    expect(controlState("open", s, "menu")).toEqual({
      kind: "ready",
      reason: null,
      reported: true,
      guarded: false,
      repeats: false,
    });
    expect(controlState("open", s, "zoom_in").repeats).toBe(true);
    expect(controlState("open", s, "waypoint").reported).toBe(false);
    expect(controlState("open", s, "power_off").guarded).toBe(true);
  });
  test("no_transport is unavailable; lock, touch-off and relay states are disabled", () => {
    const s = session();
    s.actions.rotary_step = {
      via: "n2k",
      reported: false,
      available: false,
      reason: "no_transport",
    };
    s.actions.menu = { via: "tcp6633", reported: true, available: false, reason: "mfd_locked" };
    s.actions.touch = {
      via: "tcp6633",
      reported: true,
      available: false,
      reason: "touch_disabled",
    };
    s.actions.enter = { via: "tcp6633", reported: true, available: false, reason: "video-only" };
    expect(controlState("open", s, "rotary_step").kind).toBe("unavailable");
    expect(controlState("open", s, "menu")).toMatchObject({
      kind: "disabled",
      reason: "The display is locked",
    });
    expect(controlState("open", s, "touch").kind).toBe("disabled");
    expect(controlState("open", s, "enter").reason).toMatch(/No control connection/);
  });
});

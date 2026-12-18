import { ACTION_IDS } from "@nos-mirror/protocol";
import { expect, test } from "vitest";
import { buildSession, type LinkState, parseClientMessage, unavailableReason } from "./session.ts";

const link = (over: Partial<LinkState> = {}, mfd: Partial<LinkState["mfd"]> = {}): LinkState => ({
  relay: "connected",
  mfd: {
    model: "M",
    friendlyName: "F",
    codedWidth: 1280,
    codedHeight: 720,
    locked: false,
    touchDisabled: false,
    ...mfd,
  },
  reportedButtons: new Set([1, 2, 3, 4, 5, 7, 8]),
  lockBypass: new Set([1]),
  ...over,
});

test("the session lists every action, and only 6633 actions are available", () => {
  const s = buildSession(link());
  expect(Object.keys(s.actions).sort()).toEqual([...ACTION_IDS].sort());
  expect(s.mfd.transports).toEqual(["tcp6633"]);
  expect(s.actions.menu).toEqual({ via: "tcp6633", reported: true, available: true });
  expect(s.actions.mark).toEqual({ via: "tcp6633", reported: false, available: true });
  expect(s.actions.touch).toMatchObject({ via: "tcp6633", available: true });
  expect(s.actions.rotary_step).toEqual({
    via: "n2k",
    reported: false,
    available: false,
    reason: "no_transport",
  });
  expect(s.actions.text_input).toMatchObject({ via: "usb", reason: "no_transport" });
});

test("power_off and mob_trigger carry the hold guard", () => {
  const s = buildSession(link());
  const guarded = ACTION_IDS.filter((id) => s.actions[id].guard === "hold");
  expect(guarded.sort()).toEqual(["mob_trigger", "power_off"]);
});

test("zoom and the D-pad say they repeat; nothing else does", () => {
  const s = buildSession(link());
  const repeating = ACTION_IDS.filter((id) => s.actions[id].repeats);
  expect(repeating.sort()).toEqual(["dpad_move", "zoom_in", "zoom_out"]);
  expect(s.actions.zoom_in).toEqual({
    via: "tcp6633",
    reported: true,
    repeats: true,
    available: true,
  });
});

test("a locked display allows only the bypass buttons and no touch", () => {
  const l = link({}, { locked: true });
  expect(unavailableReason("page", l)).toBeNull();
  expect(unavailableReason("menu", l)).toBe("mfd_locked");
  expect(unavailableReason("touch", l)).toBe("mfd_locked");
});

test("touch disabled affects touch only", () => {
  const l = link({}, { touchDisabled: true });
  expect(unavailableReason("touch", l)).toBe("touch_disabled");
  expect(unavailableReason("menu", l)).toBeNull();
});

test("a relay that is not connected gives its state as the reason, except for missing transports", () => {
  for (const relay of ["authorizing", "video-only"] as const) {
    expect(unavailableReason("menu", link({ relay }))).toBe(relay);
    expect(unavailableReason("touch", link({ relay }))).toBe(relay);
    expect(unavailableReason("dpad_move", link({ relay }))).toBe("no_transport");
  }
});

test("parseClientMessage accepts the protocol's messages and nothing else", () => {
  const good = [
    { type: "action", reqId: 1, id: "menu" },
    { type: "action", reqId: 2, id: "dpad_move", dir: "up" },
    { type: "hold_start", reqId: 3, id: "zoom_in" },
    { type: "hold_end", id: "zoom_in" },
    { type: "touch", x: 1, y: 2, e: 0 },
  ];
  for (const m of good) expect(parseClientMessage(m)).toEqual(m);
  const bad = [
    null,
    "menu",
    { t: "key", label: "Menu" },
    { t: "touch", x: 1, y: 2, e: 0 },
    { type: "action", reqId: "act_1", id: "menu" },
    { type: "action", reqId: 1, id: "stby_auto" },
    { type: "action", reqId: 1, id: "dpad_move", dir: "north" },
    { type: "touch", x: 1, y: 2, e: 3 },
    { type: "hold_end" },
  ];
  for (const m of bad) expect(parseClientMessage(m)).toBeNull();
});

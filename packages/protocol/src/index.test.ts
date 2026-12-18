import { expect, test } from "vitest";
import { ACTION_IDS, type ActionId, type ClientMessage } from "./index.ts";

test("action IDs are unique snake_case names", () => {
  expect(new Set(ACTION_IDS).size).toBe(ACTION_IDS.length);
  for (const id of ACTION_IDS) expect(id).toMatch(/^[a-z]+(_[a-z]+)*$/);
});

test("the autopilot key is not an action", () => {
  expect(ACTION_IDS.filter((id) => /stby|auto|pilot/.test(id))).toEqual([]);
});

test("every client message carries a type and survives JSON", () => {
  const id: ActionId = "zoom_in";
  const messages: ClientMessage[] = [
    { type: "action", reqId: 1, id },
    { type: "hold_start", reqId: 2, id },
    { type: "hold_end", id },
    { type: "touch", x: 10, y: 20, e: 0 },
  ];
  expect(JSON.parse(JSON.stringify(messages))).toEqual(messages);
  expect(messages.map((m) => m.type)).toEqual(["action", "hold_start", "hold_end", "touch"]);
});

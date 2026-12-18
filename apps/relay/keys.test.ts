import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { GAP_MS, HOLD_LIMIT_MS, KeyRunner, REPEAT_MS } from "./keys.ts";

let log: string[];
let runner: KeyRunner;

beforeEach(() => {
  vi.useFakeTimers({ now: 0 });
  log = [];
  runner = new KeyRunner(async (code, press) => {
    log.push(`${Date.now()} ${code} ${press ? "down" : "up"}`);
  });
});
afterEach(() => vi.useRealTimers());

test("a press is released after its hold time, and the next waits for the gap", async () => {
  const a = runner.press(50, 100);
  runner.press(1, 3000);
  await a.written;
  await vi.runAllTimersAsync();
  expect(log).toEqual([
    "0 50 down",
    "100 50 up",
    `${100 + GAP_MS} 1 down`,
    `${3100 + GAP_MS} 1 up`,
  ]);
});

test("a hold repeats until hold_end", async () => {
  runner.startHold("zoom_in", 78, 100);
  await vi.advanceTimersByTimeAsync(1000);
  runner.endHold("zoom_in");
  await vi.runAllTimersAsync();
  const downs = log.filter((l) => l.endsWith("down")).length;
  // Each repeat is one tap, the gap after it and the repeat interval.
  expect(downs).toBe(Math.ceil(1000 / (100 + GAP_MS + REPEAT_MS)));
  expect(log.at(-1)).toMatch(/up$/);
});

test("a hold stops by itself at its time limit", async () => {
  runner.startHold("zoom_in", 78, 100);
  await vi.advanceTimersByTimeAsync(HOLD_LIMIT_MS * 3);
  const last = Number(log.at(-1)?.split(" ")[0]);
  expect(last).toBeLessThanOrEqual(HOLD_LIMIT_MS + 1000);
  expect(log.at(-1)).toMatch(/up$/);
});

test("close releases a key that is down and refuses later presses", async () => {
  const p = runner.press(16, 3000);
  await p.written;
  await vi.advanceTimersByTimeAsync(500);
  await runner.close();
  await vi.runAllTimersAsync();
  expect(log).toEqual(["0 16 down", "500 16 up"]);
  await expect(runner.press(50, 100).written).rejects.toThrow();
});

test("a failed send rejects the press but not the ones after it", async () => {
  let fail = true;
  const r = new KeyRunner(async (code, press) => {
    if (fail) {
      fail = false;
      throw new Error("boom");
    }
    log.push(`${code} ${press}`);
  });
  const first = r.press(50, 100);
  const second = r.press(1, 100);
  await expect(first.written).rejects.toThrow("boom");
  await vi.runAllTimersAsync();
  await second.written;
  expect(log).toEqual(["1 1", "1 0"]);
});

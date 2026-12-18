import { describe, expect, test } from "vitest";
import { Detents, wheelPx } from "./rotary.ts";

describe("Detents", () => {
  test("counts whole steps and keeps the remainder", () => {
    const d = new Detents(16);
    expect(d.add(10)).toBe(0);
    expect(d.add(10)).toBe(1);
    expect(d.add(12)).toBe(1);
    expect(d.add(40)).toBe(2);
  });
  test("down is negative and the remainder carries across direction", () => {
    const d = new Detents(16);
    expect(d.add(-33)).toBe(-2);
    expect(d.add(2)).toBe(0);
    expect(d.add(-16)).toBe(0);
    expect(d.add(-1)).toBe(-1);
  });
});

test("wheelPx: scrolling up is positive; lines and pages are scaled", () => {
  expect(wheelPx(-100, 0)).toBe(100);
  expect(wheelPx(3, 1)).toBe(-120);
  expect(wheelPx(1, 2)).toBe(-800);
});

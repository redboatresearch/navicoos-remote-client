import { describe, expect, test } from "vitest";
import {
  ARRANGEMENTS,
  arrangement,
  bestFit,
  classifyRegime,
  INITIAL_LAYOUT,
  isOpen,
  placement,
  setOpen,
} from "./layout.ts";

describe("classifyRegime", () => {
  test.each([
    [1440, 900, "desktop"],
    [1220, 600, "desktop"],
    [1180, 820, "tablet"],
    [1219, 900, "tablet"],
    [844, 390, "phone-land"],
    [1440, 500, "phone-land"],
    [390, 844, "phone-port"],
    [600, 900, "phone-port"],
  ] as const)("%i×%i is %s", (w, h, regime) => {
    expect(classifyRegime(w, h)).toBe(regime);
  });
});

describe("remote layout", () => {
  test("defaults: open on desktop and phone portrait, closed on tablet and phone landscape", () => {
    expect(isOpen(INITIAL_LAYOUT, "desktop")).toBe(true);
    expect(isOpen(INITIAL_LAYOUT, "phone-port")).toBe(true);
    expect(isOpen(INITIAL_LAYOUT, "tablet")).toBe(false);
    expect(isOpen(INITIAL_LAYOUT, "phone-land")).toBe(false);
  });
  test("docks by default: right, or bottom in phone portrait; never over the display", () => {
    expect(placement(INITIAL_LAYOUT, "desktop")).toBe("right");
    expect(placement(INITIAL_LAYOUT, "tablet")).toBe("right");
    expect(placement(INITIAL_LAYOUT, "phone-land")).toBe("right");
    expect(placement(INITIAL_LAYOUT, "phone-port")).toBe("bottom");
  });
  test("float is a choice, except in phone portrait", () => {
    const l = { ...INITIAL_LAYOUT, float: true };
    expect(placement(l, "tablet")).toBe("float");
    expect(placement(l, "phone-port")).toBe("bottom");
  });
  test("each regime remembers its own open choice", () => {
    let l = setOpen(INITIAL_LAYOUT, "tablet", true);
    l = setOpen(l, "desktop", false);
    expect(isOpen(l, "tablet")).toBe(true);
    expect(isOpen(l, "desktop")).toBe(false);
    expect(isOpen(l, "phone-land")).toBe(false);
  });
});

describe("arrangement", () => {
  test("docked right or floating: one column on tall hosts, two columns on short ones", () => {
    for (const place of ["right", "float"] as const) {
      expect(arrangement(place, { width: 1440, height: 900 }, false, null)).toBe("column");
      expect(arrangement(place, { width: 1280, height: 620 }, false, null)).toBe("column");
      expect(arrangement(place, { width: 1000, height: 499 }, false, null)).toBe("two-column");
      expect(arrangement(place, { width: 1180, height: 820 }, true, null)).toBe("column");
      expect(arrangement(place, { width: 1024, height: 679 }, true, null)).toBe("two-column");
      expect(arrangement(place, { width: 844, height: 390 }, true, null)).toBe("two-column");
    }
  });
  test("docked right ignores the measured box, which follows from the arrangement", () => {
    const box = { width: 150, height: 800 };
    expect(arrangement("right", { width: 1000, height: 400 }, false, box)).toBe("two-column");
  });
  test("docked below: the arrangement with the largest unit in the box", () => {
    const at = (width: number, height: number) =>
      arrangement("bottom", { width, height: 844 }, true, { width, height });
    expect(at(390, 538)).toBe("two-column");
    expect(at(360, 351)).toBe("console");
    expect(at(120, 600)).toBe("column");
    expect(arrangement("bottom", { width: 390, height: 844 }, true, null)).toBe("two-column");
  });
  test("a box exactly an arrangement's shape picks that arrangement", () => {
    for (const [name, { w, h }] of Object.entries(ARRANGEMENTS)) {
      expect(bestFit({ width: w * 10, height: h * 10 })).toBe(name);
    }
  });
});

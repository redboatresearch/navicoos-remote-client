import { describe, expect, test } from "vitest";
import {
  clampView,
  containSize,
  fillScale,
  HOME,
  isFill,
  MAX_SCALE,
  panBy,
  toDevice,
  zoomAt,
} from "./viewport.ts";

const wide = { width: 1000, height: 500 }; // wider than 16:9
const tall = { width: 390, height: 600 };
const aspect = 1280 / 720;

describe("containSize", () => {
  test("fits by height on a wide stage and by width on a tall one", () => {
    expect(containSize(wide, aspect)).toEqual({ width: 500 * aspect, height: 500 });
    expect(containSize(tall, aspect)).toEqual({ width: 390, height: 390 / aspect });
  });
  test("is empty for an empty stage", () => {
    expect(containSize({ width: 0, height: 100 }, aspect)).toEqual({ width: 0, height: 0 });
  });
});

describe("fillScale", () => {
  test("covers the stage in both directions, so no bands", () => {
    for (const stage of [wide, tall]) {
      const fit = containSize(stage, aspect);
      const s = fillScale(stage, aspect);
      expect(fit.width * s).toBeGreaterThanOrEqual(stage.width - 1e-9);
      expect(fit.height * s).toBeGreaterThanOrEqual(stage.height - 1e-9);
    }
  });
  test("is 1 when the stage already has the video's aspect", () => {
    expect(fillScale({ width: 1280, height: 720 }, aspect)).toBeCloseTo(1);
  });
});

describe("clampView", () => {
  test("keeps the scale within 1 and MAX_SCALE", () => {
    expect(clampView({ scale: 0.2, panX: 0, panY: 0 }, wide, aspect).scale).toBe(1);
    expect(clampView({ scale: 99, panX: 0, panY: 0 }, wide, aspect).scale).toBe(MAX_SCALE);
  });
  test("centres an axis where the frame is smaller than the stage", () => {
    const v = clampView({ scale: 1, panX: 300, panY: 300 }, tall, aspect);
    expect(v).toEqual(HOME);
  });
  test("stops the frame's edge at the stage's edge", () => {
    const fit = containSize(wide, aspect);
    const v = clampView({ scale: 2, panX: 10_000, panY: -10_000 }, wide, aspect);
    expect(v.panX).toBeCloseTo((fit.width * 2 - wide.width) / 2);
    expect(v.panY).toBeCloseTo(-(fit.height * 2 - wide.height) / 2);
  });
});

describe("zoomAt", () => {
  test("keeps the focal point still", () => {
    const focus = { x: 100, y: 50 };
    const v = zoomAt(HOME, 2, focus, wide, aspect);
    // The content point under the focus before zoom: (focus - pan) / scale.
    expect((focus.x - v.panX) / v.scale).toBeCloseTo(focus.x / 1);
    expect((focus.y - v.panY) / v.scale).toBeCloseTo(focus.y / 1);
  });
  test("zooming out to 1 recentres", () => {
    const v = zoomAt(
      zoomAt(HOME, 3, { x: 200, y: 100 }, wide, aspect),
      1,
      { x: 0, y: 0 },
      wide,
      aspect,
    );
    expect(v).toEqual(HOME);
  });
});

test("panBy moves and clamps", () => {
  const v = panBy({ scale: 2, panX: 0, panY: 0 }, 20, 10, wide, aspect);
  expect(v.panX).toBe(20);
  expect(v.panY).toBe(10);
});

test("isFill is true only at the fill scale", () => {
  expect(isFill({ scale: fillScale(tall, aspect), panX: 0, panY: 0 }, tall, aspect)).toBe(true);
  expect(isFill(HOME, tall, aspect)).toBe(false);
  // No fill view exists when the stage matches the video.
  expect(isFill(HOME, { width: 1280, height: 720 }, aspect)).toBe(false);
});

describe("toDevice", () => {
  const rect = { left: 100, top: 50, width: 640, height: 360 };
  const coded = { width: 1280, height: 720 };
  test("maps the frame's corners to the display's", () => {
    expect(toDevice(100, 50, rect, coded)).toEqual({ x: 0, y: 0 });
    expect(toDevice(740, 410, rect, coded)).toEqual({ x: 1279, y: 719 });
    expect(toDevice(420, 230, rect, coded)).toEqual({ x: 640, y: 360 });
  });
  test("uses the coded size, not the frame's aspect", () => {
    // A 12:11 pixel display: drawn wider than its coded size.
    expect(toDevice(740, 410, rect, { width: 1280, height: 800 })).toEqual({ x: 1279, y: 799 });
  });
  test("is null outside the frame", () => {
    expect(toDevice(99, 60, rect, coded)).toBeNull();
    expect(toDevice(200, 411, rect, coded)).toBeNull();
  });
});

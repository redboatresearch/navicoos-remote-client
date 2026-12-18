import { expect, test } from "vitest";
import { codecFromSps, ParamSets } from "./params.ts";

// Parameter sets of a Main profile, level 3.1 stream.
const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const SPS = b64("Z01AH9oBQBbsBagICAoAAAMAAgAAAwA9HjBlQA==");
const PPS = b64("aO88gA==");
// The same stream at level 4.0 (level_idc 0x28), as a display might send in band.
const SPS40 = SPS.slice();
SPS40[3] = 0x28;
const IDR = Uint8Array.of(0x65, 0x88, 0x84);
const SLICE = Uint8Array.of(0x41, 0x9a);

test("codec string comes from the SPS bytes", () => {
  expect(codecFromSps(SPS)).toBe("avc1.4d401f");
  expect(codecFromSps(SPS40)).toBe("avc1.4d4028");
});

test("SDP parameter sets give a config at once, only once", () => {
  const p = new ParamSets(SPS, PPS);
  expect(p.take()).toEqual({
    type: "config",
    codec: "avc1.4d401f",
    sps: Array.from(SPS),
    pps: Array.from(PPS),
  });
  expect(p.ready).toBe(true);
  p.observe([SPS, PPS, IDR]);
  expect(p.take()).toBeNull();
});

test("without SDP parameter sets, the first keyframe's in-band ones are used", () => {
  const p = new ParamSets(null, null);
  expect(p.take()).toBeNull();
  expect(p.ready).toBe(false);
  p.observe([SLICE]);
  expect(p.take()).toBeNull();
  p.observe([SPS, PPS, IDR]);
  expect(p.take()?.codec).toBe("avc1.4d401f");
  expect(p.ready).toBe(true);
});

test("an in-band SPS that differs from the SDP's replaces it", () => {
  const p = new ParamSets(SPS, PPS);
  p.take();
  p.observe([SPS40, PPS, IDR]);
  const cfg = p.take();
  expect(cfg?.codec).toBe("avc1.4d4028");
  expect(cfg?.sps).toEqual(Array.from(SPS40));
  expect(p.take()).toBeNull();
});

test("a truncated SPS from the SDP is ignored", () => {
  const p = new ParamSets(Uint8Array.of(0x67, 0x4d), PPS);
  expect(p.take()).toBeNull();
  p.observe([SPS]);
  expect(p.take()?.codec).toBe("avc1.4d401f");
});

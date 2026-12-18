import { expect, test } from "vitest";
import { buildAvcc, parseFrame } from "./decoder.ts";

test("buildAvcc wraps one SPS and one PPS with 4-byte lengths", () => {
  const sps = Uint8Array.from([0x67, 0x4d, 0x40, 0x1f, 0xaa]);
  const pps = Uint8Array.from([0x68, 0xee]);
  expect([...buildAvcc(sps, pps)]).toEqual([
    1,
    0x4d,
    0x40,
    0x1f,
    0xff,
    0xe1,
    0,
    5,
    ...sps,
    1,
    0,
    2,
    ...pps,
  ]);
});

test("parseFrame reads the keyframe flag, timestamp and payload", () => {
  const buf = new ArrayBuffer(12);
  const v = new DataView(buf);
  v.setUint8(0, 1);
  v.setBigUint64(1, 123456789n, false);
  v.setUint8(9, 0xab);
  const f = parseFrame(buf);
  expect(f.key).toBe(true);
  expect(f.timestamp).toBe(123456789);
  expect([...f.data]).toEqual([0xab, 0, 0]);
});

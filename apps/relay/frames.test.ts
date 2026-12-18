import { expect, test } from "vitest";
import { encodeFrame, FrameGate, makeToMicros } from "./frames.ts";

test("encodeFrame writes flags, a big-endian microsecond timestamp and length-prefixed slices", () => {
  const nals = [
    Uint8Array.of(0x09, 0xf0), // AUD
    Uint8Array.of(0x67, 1), // SPS
    Uint8Array.of(0x68, 2), // PPS
    Uint8Array.of(0x06, 3), // SEI
    Uint8Array.of(0x0c, 0xff), // filler
    Uint8Array.of(0x65, 0xaa, 0xbb), // IDR slice
    Uint8Array.of(0x41, 0xcc), // non-IDR slice
  ];
  expect(Array.from(encodeFrame(nals, true, 0x0102030405) ?? [])).toEqual([
    1,
    0,
    0,
    0,
    0x01,
    0x02,
    0x03,
    0x04,
    0x05, // flags, timestamp
    0,
    0,
    0,
    3,
    0x65,
    0xaa,
    0xbb,
    0,
    0,
    0,
    2,
    0x41,
    0xcc,
  ]);
  expect(encodeFrame([Uint8Array.of(0x41, 0xcc)], false, 0)?.[0]).toBe(0);
});

test("encodeFrame gives null when every NAL is filtered out", () => {
  expect(encodeFrame([Uint8Array.of(0x67, 1), Uint8Array.of(0x06, 3)], true, 0)).toBeNull();
  expect(encodeFrame([], false, 0)).toBeNull();
});

test("makeToMicros counts from the first timestamp and survives the 32-bit wrap", () => {
  const toMicros = makeToMicros();
  expect(toMicros(0xffff_ff00, 90000)).toBe(0);
  expect(toMicros(0xffff_ff00 + 9000, 90000)).toBe(100_000); // past 2^32
});

test("FrameGate sends while the buffer is under the limit", () => {
  const gate = new FrameGate(() => {}, 1000);
  expect(gate.admit(0, false)).toBe(true);
  expect(gate.admit(1000, false)).toBe(true);
});

test("FrameGate drops under pressure and resumes only on a keyframe under the limit", () => {
  const log: string[] = [];
  const gate = new FrameGate((msg) => log.push(msg), 1000);
  expect(gate.admit(1001, false)).toBe(false); // starts dropping
  expect(gate.admit(5000, true)).toBe(false); // keyframe, still behind
  expect(gate.admit(0, false)).toBe(false); // caught up, but a delta frame
  expect(log).toHaveLength(1);
  expect(gate.admit(0, true)).toBe(true); // keyframe under the limit
  expect(log).toHaveLength(2);
  expect(log[1]).toContain("after dropping 3 frames");
  expect(gate.admit(0, false)).toBe(true);
});

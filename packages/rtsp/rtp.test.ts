import { expect, test } from "vitest";
import { type AccessUnitMeta, H264Depacketizer } from "./depacketizer.ts";
import { parseRTPPacket } from "./rtp.ts";

// 12-byte RTP header: V=2, marker set, PT 96, seq 0x1234, timestamp 0x01020304.
function rtp(payload: number[], { marker = true, timestamp = 0x01020304 } = {}): Uint8Array {
  const header = [
    0x80,
    (marker ? 0x80 : 0) | 96,
    0x12,
    0x34,
    (timestamp >>> 24) & 0xff,
    (timestamp >>> 16) & 0xff,
    (timestamp >>> 8) & 0xff,
    timestamp & 0xff,
    0xde,
    0xad,
    0xbe,
    0xef,
  ];
  return Uint8Array.from([...header, ...payload]);
}

test("parseRTPPacket reads the fixed header and payload", () => {
  const p = parseRTPPacket(rtp([0x65, 0xaa, 0xbb]));
  expect(p.id).toBe(0x1234);
  expect(p.timestamp).toBe(0x01020304);
  expect(p.marker).toBe(1);
  expect(p.payloadType).toBe(96);
  expect(p.padding).toBe(0);
  expect(p.hasExtensions).toBe(0);
  expect(Array.from(p.payload)).toEqual([0x65, 0xaa, 0xbb]);
  expect(p.length).toBe(3);
});

test("parseRTPPacket skips CSRCs and an extension header and trims padding", () => {
  const bytes = Uint8Array.from([
    0xb1, // V=2, P=1, X=1, CC=1
    96,
    0,
    1,
    0,
    0,
    0,
    9,
    0,
    0,
    0,
    1,
    ...[1, 2, 3, 4], // CSRC
    ...[0xbe, 0xde, 0, 1], // extension header, one word
    ...[9, 9, 9, 9], // extension word
    0x41,
    0x01, // payload
    0,
    2, // two padding bytes, the last holds the count
  ]);
  const p = parseRTPPacket(bytes);
  expect(p.marker).toBe(0);
  expect(p.paddingLength).toBe(2);
  expect(Array.from(p.payload)).toEqual([0x41, 0x01]);
});

function collect(): { units: { nals: number[][]; meta: AccessUnitMeta }[]; d: H264Depacketizer } {
  const units: { nals: number[][]; meta: AccessUnitMeta }[] = [];
  const d = new H264Depacketizer((nals, meta) => {
    units.push({ nals: nals.map((n) => Array.from(n)), meta });
  });
  return { units, d };
}

test("depacketizer emits a single NAL on the marker bit", () => {
  const { units, d } = collect();
  d.processRTPPacket(parseRTPPacket(rtp([0x41, 1, 2])));
  expect(units).toEqual([
    { nals: [[0x41, 1, 2]], meta: { marker: true, timestamp: 0x01020304, isKeyframe: false } },
  ]);
});

test("depacketizer splits STAP-A and reassembles FU-A into one keyframe AU", () => {
  const { units, d } = collect();
  // STAP-A (type 24) carrying a 2-byte SPS and a 1-byte PPS.
  d.processRTPPacket(parseRTPPacket(rtp([0x78, 0, 2, 0x67, 0x42, 0, 1, 0x68], { marker: false })));
  // FU-A (type 28, NRI 3) of an IDR slice (type 5): start, middle, end.
  d.processRTPPacket(parseRTPPacket(rtp([0x7c, 0x85, 0xa0], { marker: false })));
  d.processRTPPacket(parseRTPPacket(rtp([0x7c, 0x05, 0xa1], { marker: false })));
  d.processRTPPacket(parseRTPPacket(rtp([0x7c, 0x45, 0xa2])));
  expect(units).toHaveLength(1);
  expect(units[0]?.nals).toEqual([[0x67, 0x42], [0x68], [0x65, 0xa0, 0xa1, 0xa2]]);
  expect(units[0]?.meta.isKeyframe).toBe(true);
});

test("depacketizer closes an AU when the timestamp changes without a marker", () => {
  const { units, d } = collect();
  d.processRTPPacket(parseRTPPacket(rtp([0x41, 1], { marker: false, timestamp: 1000 })));
  d.processRTPPacket(parseRTPPacket(rtp([0x41, 2], { marker: false, timestamp: 4000 })));
  expect(units).toEqual([
    { nals: [[0x41, 1]], meta: { marker: true, timestamp: 1000, isKeyframe: false } },
  ]);
});

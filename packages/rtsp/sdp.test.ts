import { expect, test } from "vitest";
import { parseSdp } from "./sdp.ts";

const SDP = [
  "v=0",
  "o=- 0 0 IN IP4 127.0.0.1",
  "s=test",
  "t=0 0",
  "m=video 0 RTP/AVP 96",
  "a=rtpmap:96 H264/90000",
  "a=fmtp:96 packetization-mode=1;profile-level-id=42001E;sprop-parameter-sets=Z0IAHqs=,aM44gA==",
  "a=control:trackID=1",
  "",
].join("\r\n");

test("parseSdp extracts the H.264 stream config", () => {
  const cfg = parseSdp(SDP, "rtsp://10.0.0.1:8554/screenmirror/");
  expect(cfg.controlUrl).toBe("rtsp://10.0.0.1:8554/screenmirror/trackID=1");
  expect(Array.from(cfg.sps ?? [])).toEqual([0x67, 0x42, 0x00, 0x1e, 0xab]);
  expect(Array.from(cfg.pps ?? [])).toEqual([0x68, 0xce, 0x38, 0x80]);
  expect(cfg.payloadType).toBe(96);
  expect(cfg.clockRate).toBe(90000);
});

test("parseSdp gives null parameter sets when the SDP has none or bad ones", () => {
  const none = parseSdp(SDP.replace(";sprop-parameter-sets=Z0IAHqs=,aM44gA==", ""), "rtsp://x/");
  expect(none.sps).toBeNull();
  expect(none.pps).toBeNull();
  const noFmtp = parseSdp(SDP.replace(/a=fmtp:.*\r\n/, ""), "rtsp://x/");
  expect(noFmtp.sps).toBeNull();
  const swapped = parseSdp(SDP.replace("Z0IAHqs=,aM44gA==", "aM44gA==,Z0IAHqs="), "rtsp://x/");
  expect(swapped.sps).toBeNull();
  expect(swapped.pps).toBeNull();
});

test("parseSdp throws without an H.264 video section", () => {
  expect(() =>
    parseSdp("v=0\r\nm=audio 0 RTP/AVP 0\r\na=rtpmap:0 PCMU/8000\r\n", "rtsp://x/"),
  ).toThrow("No H264 video media section found in SDP");
});

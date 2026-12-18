import { expect, test } from "vitest";
import { generateAuthString, getMD5Hash, parseAuthChallenge } from "./auth.ts";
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
  expect(cfg.codecString).toBe("avc1.42001e");
  expect(Array.from(cfg.sps)).toEqual([0x67, 0x42, 0x00, 0x1e, 0xab]);
  expect(Array.from(cfg.pps)).toEqual([0x68, 0xce, 0x38, 0x80]);
  expect(cfg.payloadType).toBe(96);
  expect(cfg.clockRate).toBe(90000);
});

test("parseSdp throws without an H.264 video section", () => {
  expect(() =>
    parseSdp("v=0\r\nm=audio 0 RTP/AVP 0\r\na=rtpmap:0 PCMU/8000\r\n", "rtsp://x/"),
  ).toThrow("No H264 video media section found in SDP");
});

// RFC 2617 section 3.5 example credentials. The client sends no qop, so the
// response is MD5(HA1:nonce:HA2) (the RFC 2069 form).
test("Digest Authorization header matches the RFC 2617 example inputs", async () => {
  expect(await getMD5Hash("Mufasa:testrealm@host.com:Circle Of Life")).toBe(
    "939e7578ed9e3c518a452acee763bce9",
  );
  const opts = parseAuthChallenge(
    'Digest realm="testrealm@host.com", nonce="dcd98b7102dd2f0e8b11d0f600bfb0c093"',
  );
  expect(opts).toEqual({
    type: "Digest",
    algorithm: "MD5",
    realm: "testrealm@host.com",
    nonce: "dcd98b7102dd2f0e8b11d0f600bfb0c093",
  });
  expect(await generateAuthString(opts, "Mufasa", "Circle Of Life", "GET", "/dir/index.html")).toBe(
    'Digest username="Mufasa",realm="testrealm@host.com",' +
      'nonce="dcd98b7102dd2f0e8b11d0f600bfb0c093",uri="/dir/index.html",' +
      'response="670fd8c2df070c60b045671b8b24ff02"',
  );
});

test("Basic Authorization header is base64 of user:password", async () => {
  expect(
    await generateAuthString({ type: "Basic" }, "admin", "secret", "OPTIONS", "rtsp://x/"),
  ).toBe("Basic YWRtaW46c2VjcmV0");
});

import { expect, test } from "vitest";
import { generateAuthString, getMD5Hash, parseAuthChallenge } from "./auth.ts";

// RFC 2617 section 3.5 example credentials. The client sends no qop, so the
// response is MD5(HA1:nonce:HA2) (the RFC 2069 form).
test("Digest Authorization header matches the RFC 2617 example inputs", () => {
  expect(getMD5Hash("Mufasa:testrealm@host.com:Circle Of Life")).toBe(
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
  expect(generateAuthString(opts, "Mufasa", "Circle Of Life", "GET", "/dir/index.html")).toBe(
    'Digest username="Mufasa",realm="testrealm@host.com",' +
      'nonce="dcd98b7102dd2f0e8b11d0f600bfb0c093",uri="/dir/index.html",' +
      'response="670fd8c2df070c60b045671b8b24ff02"',
  );
});

test("Basic Authorization header is base64 of user:password", () => {
  expect(generateAuthString({ type: "Basic" }, "admin", "secret", "OPTIONS", "rtsp://x/")).toBe(
    "Basic YWRtaW46c2VjcmV0",
  );
});

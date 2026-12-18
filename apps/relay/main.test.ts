import { once } from "node:events";
import http from "node:http";
import net from "node:net";
import { expect, test, vi } from "vitest";
import { buildAvccAu, frameForClient, handleRequest } from "./main.ts";

test("buildAvccAu length-prefixes slices and drops SEI, SPS, PPS, AUD and filler", () => {
  const nals = [
    Uint8Array.of(0x09, 0xf0), // AUD
    Uint8Array.of(0x67, 1), // SPS
    Uint8Array.of(0x68, 2), // PPS
    Uint8Array.of(0x06, 3), // SEI
    Uint8Array.of(0x0c, 0xff), // filler
    Uint8Array.of(0x65, 0xaa, 0xbb), // IDR slice
    Uint8Array.of(0x41, 0xcc), // non-IDR slice
  ];
  expect(Array.from(buildAvccAu(nals))).toEqual([
    0, 0, 0, 3, 0x65, 0xaa, 0xbb, 0, 0, 0, 2, 0x41, 0xcc,
  ]);
  expect(buildAvccAu([Uint8Array.of(0x67, 1)]).length).toBe(0);
});

test("frameForClient writes the keyframe flag and a big-endian microsecond timestamp", () => {
  const frame = frameForClient(Uint8Array.of(0, 0, 0, 1, 0x65), true, 0x0102030405);
  expect(Array.from(frame)).toEqual([1, 0, 0, 0, 0x01, 0x02, 0x03, 0x04, 0x05, 0, 0, 0, 1, 0x65]);
  expect(frameForClient(Uint8Array.of(), false, 0)[0]).toBe(0);
});

test("handleRequest answers 500 when the URL cannot be parsed, and keeps serving", async () => {
  const server = http.createServer(handleRequest);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as net.AddressInfo;
  const raw = async (path: string): Promise<string> => {
    const sock = net.connect({ host: "127.0.0.1", port });
    sock.end(`GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`);
    let reply = "";
    for await (const chunk of sock) reply += String(chunk);
    return reply;
  };
  const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    expect(await raw("//[")).toMatch(/^HTTP\/1\.1 500 /);
    expect(await raw("/missing")).toMatch(/^HTTP\/1\.1 404 /);
  } finally {
    errorSpy.mockRestore();
    server.close();
  }
});

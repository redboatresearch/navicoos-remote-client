import { once } from "node:events";
import http from "node:http";
import net from "node:net";
import { expect, test, vi } from "vitest";
import { handleRequest } from "./main.ts";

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
    // 200 once apps/web is built, 503 with a note before; never a crash.
    expect([200, 503]).toContain((await fetch(`http://127.0.0.1:${port}/`)).status);
  } finally {
    errorSpy.mockRestore();
    server.close();
  }
});

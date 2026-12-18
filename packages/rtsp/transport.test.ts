import dgram from "node:dgram";
import { once } from "node:events";
import net from "node:net";
import { afterEach, expect, test } from "vitest";
import { TcpTransport, UdpReceiver } from "./transport.ts";

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const fn of cleanups.splice(0)) fn();
});

/** A loopback TCP server on an ephemeral port that runs `onConn` per connection. */
async function tcpServer(onConn: (sock: net.Socket) => void): Promise<number> {
  const sockets: net.Socket[] = [];
  const server = net.createServer((sock) => {
    sockets.push(sock);
    sock.on("error", () => {});
    onConn(sock);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  cleanups.push(() => {
    for (const s of sockets) s.destroy();
    server.close();
  });
  return (server.address() as net.AddressInfo).port;
}

test("TcpTransport reports onError then onClose when onData throws", async () => {
  const port = await tcpServer((sock) => sock.write("hello"));
  const t = new TcpTransport();
  cleanups.push(() => t.close());
  await t.connect("127.0.0.1", port);

  const events: string[] = [];
  const done = new Promise<void>((resolve) => {
    t.listen(
      () => {
        events.push("data");
        throw new Error("consumer failed");
      },
      () => {
        events.push("close");
        resolve();
      },
      (err) => events.push(`error:${(err as Error).message}`),
    );
  });
  await done;
  expect(events).toEqual(["data", "error:consumer failed", "close"]);
});

test("TcpTransport closed during connect destroys the socket and delivers nothing", async () => {
  let serverSide: net.Socket | undefined;
  const port = await tcpServer((sock) => {
    serverSide = sock;
    sock.write("hello");
  });
  const t = new TcpTransport();
  const connecting = t.connect("127.0.0.1", port);
  t.close();
  await connecting;

  const events: string[] = [];
  t.listen(
    () => events.push("data"),
    () => events.push("close"),
    () => events.push("error"),
  );
  // The server sees the client's socket go away.
  await new Promise<void>((resolve) => {
    const wait = () =>
      serverSide ? serverSide.once("close", () => resolve()) : setImmediate(wait);
    wait();
  });
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(events).toEqual([]);
});

test("UdpReceiver stops delivering after onMessage throws, without crashing", async () => {
  // Find a free port, then bind the receiver to it.
  const probe = dgram.createSocket("udp4");
  probe.bind(0, "127.0.0.1");
  await once(probe, "listening");
  const port = probe.address().port;
  probe.close();

  const rx = new UdpReceiver(port);
  await rx.bind();
  cleanups.push(() => rx.close());

  let calls = 0;
  const first = new Promise<void>((resolve) => {
    rx.listen(() => {
      calls++;
      resolve();
      throw new Error("consumer failed");
    });
  });

  const tx = dgram.createSocket("udp4");
  cleanups.push(() => tx.close());
  const send = () =>
    new Promise<void>((resolve, reject) =>
      tx.send(Uint8Array.of(1), port, "127.0.0.1", (err) => (err ? reject(err) : resolve())),
    );
  await send();
  await first;
  await send();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(calls).toBe(1);
});

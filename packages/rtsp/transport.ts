// TCP, TLS and UDP sockets for the RTSP client.

import dgram from "node:dgram";
import { once } from "node:events";
import net from "node:net";
import tls from "node:tls";

export type DataCallback = (chunk: Uint8Array) => void;

export type CloseCallback = () => void;

export type ErrorCallback = (err: unknown) => void;

export interface StreamTransport {
  /** Write bytes to the remote. Returns when the write is flushed. */
  write(bytes: Uint8Array): Promise<void>;

  /** Register data, close and error callbacks and start reading. */
  listen(onData: DataCallback, onClose: CloseCallback, onError: ErrorCallback): void;

  close(): void;
}

/**
 * View a Node Buffer as a plain Uint8Array (zero-copy), so consumers keep
 * Uint8Array semantics: Buffer#slice returns a view, Uint8Array#slice copies.
 */
function asUint8Array(chunk: Buffer): Uint8Array {
  return new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength);
}

/** Write and resolve once Node has handed the bytes to the OS, like a stream writer. */
function writeAll(socket: net.Socket, bytes: Uint8Array): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.write(bytes, (err) => (err ? reject(err) : resolve()));
  });
}

/**
 * Wire a stream socket's events to the callbacks.
 * Node emits "error" then "close" for a failed socket and "close" alone for
 * EOF, so this keeps the error-then-close order. Nothing is delivered after
 * close(). If onData throws, report onError then onClose and stop reading
 * this connection. Attaching "data" switches the socket to flowing mode;
 * anything received since connect was buffered until now.
 */
function pumpStream(
  conn: net.Socket,
  isClosed: () => boolean,
  onData: DataCallback,
  onClose: CloseCallback,
  onError: ErrorCallback,
): void {
  let stopped = false;
  conn.on("data", (chunk: Buffer) => {
    if (stopped || isClosed()) return;
    try {
      onData(asUint8Array(chunk));
    } catch (err) {
      stopped = true;
      conn.pause();
      onError(err);
      onClose();
    }
  });
  conn.on("error", (err) => {
    if (!stopped && !isClosed()) onError(err);
  });
  conn.on("close", () => {
    if (!stopped && !isClosed()) onClose();
  });
}

export class TcpTransport implements StreamTransport {
  private _conn: net.Socket | null = null;
  private _closed = false;

  async connect(hostname: string, port: number): Promise<void> {
    const conn = net.connect({ host: hostname, port });
    // once() rejects if the socket emits "error" before "connect".
    await once(conn, "connect");
    this._conn = conn;
    // close() during connect had no socket to destroy.
    if (this._closed) conn.destroy();
  }

  async write(bytes: Uint8Array): Promise<void> {
    if (!this._conn) throw new Error("TcpTransport: not connected");
    await writeAll(this._conn, bytes);
  }

  listen(onData: DataCallback, onClose: CloseCallback, onError: ErrorCallback): void {
    if (!this._conn) throw new Error("TcpTransport: not connected");
    this._pump(this._conn, onData, onClose, onError);
  }

  close(): void {
    if (this._closed) return;
    this._closed = true;
    // destroy(), not end(): no data events after close().
    this._conn?.destroy();
  }

  private _pump(
    conn: net.Socket,
    onData: DataCallback,
    onClose: CloseCallback,
    onError: ErrorCallback,
  ): void {
    pumpStream(conn, () => this._closed, onData, onClose, onError);
  }
}

export class TlsTransport implements StreamTransport {
  private _conn: tls.TLSSocket | null = null;
  private _closed = false;

  /** Connect with TLS; the certificate is verified. */
  async connect(hostname: string, port: number): Promise<void> {
    const conn = tls.connect({ host: hostname, port });
    await once(conn, "secureConnect");
    this._conn = conn;
    if (this._closed) conn.destroy();
  }

  async write(bytes: Uint8Array): Promise<void> {
    if (!this._conn) throw new Error("TlsTransport: not connected");
    await writeAll(this._conn, bytes);
  }

  listen(onData: DataCallback, onClose: CloseCallback, onError: ErrorCallback): void {
    if (!this._conn) throw new Error("TlsTransport: not connected");
    this._pump(this._conn, onData, onClose, onError);
  }

  close(): void {
    if (this._closed) return;
    this._closed = true;
    this._conn?.destroy();
  }

  private _pump(
    conn: tls.TLSSocket,
    onData: DataCallback,
    onClose: CloseCallback,
    onError: ErrorCallback,
  ): void {
    pumpStream(conn, () => this._closed, onData, onClose, onError);
  }
}

export interface NetAddr {
  transport: "udp";
  hostname: string;
  port: number;
}

export type DatagramCallback = (data: Uint8Array, remoteAddr: NetAddr) => void;

/** One UDP socket on a local port: receives, and can send once (NAT hole-punch). */
export class UdpReceiver {
  private _socket: dgram.Socket | null = null;
  private _closed = false;
  private _port: number;

  constructor(port: number) {
    this._port = port;
  }

  get port(): number {
    return this._port;
  }

  /** Bind `this._port` on all interfaces; rejects on a bind error. */
  async bind(): Promise<void> {
    const socket = dgram.createSocket("udp4");
    socket.bind(this._port, "0.0.0.0");
    await once(socket, "listening");
    // Errors after bind are dropped.
    socket.on("error", () => {});
    this._socket = socket;
  }

  listen(onMessage: DatagramCallback): void {
    if (!this._socket) throw new Error("UdpReceiver: not bound");
    this._pump(this._socket, onMessage);
  }

  /** Send one datagram to host:port (NAT hole-punch). */
  async send(data: Uint8Array, host: string, port: number): Promise<void> {
    if (!this._socket) throw new Error("UdpReceiver: not bound");
    await sendDatagram(this._socket, data, host, port);
  }

  close(): void {
    if (this._closed) return;
    this._closed = true;
    try {
      this._socket?.close();
    } catch {}
  }

  private _pump(socket: dgram.Socket, onMessage: DatagramCallback): void {
    const handler = (msg: Buffer, rinfo: dgram.RemoteInfo): void => {
      if (this._closed) return;
      try {
        onMessage(asUint8Array(msg), {
          transport: "udp",
          hostname: rinfo.address,
          port: rinfo.port,
        });
      } catch {
        // Stop delivering after onMessage throws.
        socket.off("message", handler);
      }
    };
    socket.on("message", handler);
  }
}

function sendDatagram(
  socket: dgram.Socket,
  data: Uint8Array,
  host: string,
  port: number,
): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.send(data, port, host, (err) => (err ? reject(err) : resolve()));
  });
}

/** Send one UDP datagram from a fresh socket, then close it. */
export async function sendUdpOnce(host: string, port: number, data: Uint8Array): Promise<void> {
  const sock = dgram.createSocket("udp4");
  sock.bind(0, "0.0.0.0");
  try {
    await once(sock, "listening");
    await sendDatagram(sock, data, host, port);
  } finally {
    sock.close();
  }
}

// Phase-B faithful port: abstracts the socket operations that RTSPClient
// performs inline against Node's net.Socket / tls.TLSSocket / dgram.Socket.
//
// Backed by node:net (TcpTransport), node:tls (TlsTransport) and node:dgram
// (UdpReceiver, sendUdpOnce).
//
// RTSPClient uses its TCP/TLS socket for three things:
//   1. write text (RTSP requests) and binary (interleaved RTP frames)
//   2. receive a continuous byte stream (drives the _onData state machine)
//   3. detect close / error
//
// It uses UDP sockets only for receiving RTP/RTCP datagrams (each socket is
// bound to a local port; the client also sends a single empty "hole punch"
// packet per socket before playback).
//
// This file defines a minimal interface for each role and provides concrete
// Node-backed implementations. RTSPClient (built in wave B2) will accept these
// via constructor injection rather than constructing Node sockets inline.

import dgram from "node:dgram";
import { once } from "node:events";
import net from "node:net";
import tls from "node:tls";

// ---------------------------------------------------------------------------
// Shared callback types
// ---------------------------------------------------------------------------

/** Called when data arrives on the socket. */
export type DataCallback = (chunk: Uint8Array) => void;

/** Called when the socket closes (either end). */
export type CloseCallback = () => void;

/** Called when the socket encounters an error. */
export type ErrorCallback = (err: unknown) => void;

// ---------------------------------------------------------------------------
// StreamTransport — TCP / TLS (full-duplex, stream-oriented)
// ---------------------------------------------------------------------------

/** Minimal contract for a connected TCP or TLS stream socket. */
export interface StreamTransport {
  /** Write bytes to the remote. Returns when the write is flushed. */
  write(bytes: Uint8Array): Promise<void>;

  /**
   * Register callbacks for incoming data, close, and error events.
   * Starts the read-pump if not already running.
   * Phase-B note: mirrors RTSPClient's pattern of calling socket.on() after
   * connect, before the first request is sent.
   */
  listen(onData: DataCallback, onClose: CloseCallback, onError: ErrorCallback): void;

  /** Gracefully close the connection (sends FIN). */
  close(): void;
}

// ---------------------------------------------------------------------------
// Socket helpers shared by TcpTransport and TlsTransport
// ---------------------------------------------------------------------------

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
 * Wire a stream socket's events to the callbacks, as the old read pump did.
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

// ---------------------------------------------------------------------------
// TcpTransport
// ---------------------------------------------------------------------------

export class TcpTransport implements StreamTransport {
  private _conn: net.Socket | null = null;
  private _closed = false;

  /** Connect to host:port. Resolves when the TCP handshake completes. */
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
    // destroy(), not end(): close both directions now, so no further data
    // events arrive after close(), as with the stream-reader version.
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

// ---------------------------------------------------------------------------
// TlsTransport
// ---------------------------------------------------------------------------

export class TlsTransport implements StreamTransport {
  private _conn: tls.TLSSocket | null = null;
  private _closed = false;

  /**
   * Connect to host:port with TLS.
   * Phase-B note: Yellowstone passes `rejectUnauthorized: false` for rtsps://.
   * The certificate is verified against the default root store here, as it
   * was in the previous runtime (its empty caCerts list only added no roots).
   */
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

// ---------------------------------------------------------------------------
// UdpReceiver — one-way receive + one-shot send (for hole-punch)
// ---------------------------------------------------------------------------

/** Address of a datagram's sender. */
export interface NetAddr {
  transport: "udp";
  hostname: string;
  port: number;
}

/** Callback invoked for each arriving UDP datagram. */
export type DatagramCallback = (data: Uint8Array, remoteAddr: NetAddr) => void;

/**
 * Wraps a single dgram.Socket bound to a local UDP port.
 * Mirrors Yellowstone's dgram.Socket: bind to a port, receive messages,
 * and optionally send a single packet (NAT hole-punch).
 */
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

  /**
   * Bind the UDP socket to `this._port` on all interfaces.
   * Phase-B note: Yellowstone awaits a Promise wrapping dgram.bind callback;
   * so does this. Rejects on a bind error such as EADDRINUSE.
   */
  async bind(): Promise<void> {
    const socket = dgram.createSocket("udp4");
    socket.bind(this._port, "0.0.0.0");
    await once(socket, "listening");
    // Errors after bind are dropped, as the receive loop did before.
    socket.on("error", () => {});
    this._socket = socket;
  }

  /**
   * Start delivering received datagrams to `onMessage`.
   * Non-blocking — messages arrive as socket events.
   */
  listen(onMessage: DatagramCallback): void {
    if (!this._socket) throw new Error("UdpReceiver: not bound");
    this._pump(this._socket, onMessage);
  }

  /**
   * Send a single datagram to host:port (used for NAT hole-punch).
   * Phase-B faithful: Yellowstone calls rtpReceiver.send(Buffer.from(""), ...)
   * immediately after bind; the payload is typically zero bytes.
   */
  async send(data: Uint8Array, host: string, port: number): Promise<void> {
    if (!this._socket) throw new Error("UdpReceiver: not bound");
    await sendDatagram(this._socket, data, host, port);
  }

  close(): void {
    if (this._closed) return;
    this._closed = true;
    try {
      this._socket?.close();
    } catch {
      // Ignore.
    }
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
        // The old receive loop ended on a throw; stop delivering likewise.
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

// ---------------------------------------------------------------------------
// One-shot UDP send helper (mirrors Yellowstone's _sendUDPData which creates
// a fresh dgram socket, sends, then closes it immediately).
// ---------------------------------------------------------------------------

/**
 * Send a single UDP datagram and discard the socket.
 * Phase-B faithful port of RTSPClient._sendUDPData.
 */
export async function sendUdpOnce(host: string, port: number, data: Uint8Array): Promise<void> {
  // Bind to port 0 to let the OS assign an ephemeral source port.
  const sock = dgram.createSocket("udp4");
  sock.bind(0, "0.0.0.0");
  try {
    await once(sock, "listening");
    await sendDatagram(sock, data, host, port);
  } finally {
    sock.close();
  }
}

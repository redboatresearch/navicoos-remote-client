// remotecontrold client — drives touch + button input on the B&G/Navico MFD.
//
// Faithful port of the control path in reference-client/navicoos_remote_client
// (core.py + cli.py). Speaks the device's TCP protocol on port 6633 over the
// same WireGuard tunnel the RTSP video uses, reusing TcpTransport.
//
// Wire format (all big-endian):
//   Every packet is [uint16 payload-length][payload]; the length excludes itself.
//   PING is the one exception that is hand-built with its length already inline.
//
// Handshake (must complete before sending events):
//   1. PING        -> 00 06 00 01 <u32 ping id>  (any id; the device echoes it)
//   2. PING REPLY  <- device info + key table + resolution
//   3. AUTH        -> opcode 0x0003 + 6-byte client id + 32-byte client name
//   4. LOCK STATUS <- opcode 0x0006, only if the display is locked (may also
//                     arrive at any later time)
//   5. AUTH RESULT <- opcode 0x0004 + client id + u8 result (1 = authorised).
//                     Arrives only after someone taps Allow on the MFD if the
//                     client id is not remembered.
//
// Events:
//   TOUCH  opcode 0x1001: timestamp(u32) x(u16) y(u16) event_type(u8) count(u8)
//          event_type 0=down 1=move 2=up; x/y framebuffer pixels.
//   KEY    opcode 0x1003: keycode(u32) value(u32). keycode is a Linux KEY_*
//          code; value 1 = press, 0 = release. Holding = delaying the release.
//
// Full reference: docs/reference/ (messages.md, key-codes.md).

import { TcpTransport } from "./transport.ts";

const REMOTECONTROLD_PORT = 6633;

const OP_PING = 0x0001;
const OP_AUTH = 0x0003;
const OP_AUTH_ACK = 0x0004;
const OP_LOCK_STATUS = 0x0006;
const OP_TOUCH = 0x1001;
const OP_KEY = 0x1003;

/** Ping id sent by the original iPad client. Any value works; the MFD echoes it. */
const PING_MAGIC = 0x4403d7c3;

/** Hand-built PING: length(6) opcode(1) ping id (any value; echoed back). */
const PING_PACKET = (() => {
  const b = new Uint8Array(8);
  const dv = new DataView(b.buffer);
  dv.setUint16(0, 6, false);
  dv.setUint16(2, OP_PING, false);
  dv.setUint32(4, PING_MAGIC, false);
  return b; // 00 06 00 01 44 03 d7 c3
})();

/**
 * Navico button index (1-12) -> label and the Linux key code every shipped
 * config uses for it. See docs/reference/key-codes.md. The device reports
 * only the subset its bezel has, but it injects any of these when the display
 * is unlocked.
 */
const BUTTON_MAP: Record<number, { label: string; keycode: number }> = {
  0x01: { label: "Page", keycode: 25 }, // KEY_P
  0x02: { label: "Menu", keycode: 50 }, // KEY_M
  0x03: { label: "Zoom In", keycode: 78 }, // KEY_KPPLUS
  0x04: { label: "Zoom Out", keycode: 74 }, // KEY_KPMINUS
  0x05: { label: "Power", keycode: 16 }, // KEY_Q
  0x06: { label: "Waypoint", keycode: 45 }, // KEY_X (same key as Mark)
  0x07: { label: "Enter", keycode: 28 }, // KEY_ENTER
  0x08: { label: "Cancel", keycode: 1 }, // KEY_ESC
  0x09: { label: "MOB", keycode: 44 }, // KEY_Z
  0x0a: { label: "Goto", keycode: 34 }, // KEY_G
  0x0b: { label: "Mark", keycode: 45 }, // KEY_X
  0x0c: { label: "WheelKey", keycode: 38 }, // KEY_L ("user")
};

export interface DeviceButton {
  /** Navico button index (1-12). */
  index: number;
  /** Human-readable function label, e.g. "Menu". */
  label: string;
  /** Linux key code to send: from the PING reply if reported, else the default. */
  keycode: number;
  /** True if the device listed this button in its PING reply. */
  reported: boolean;
}

export interface DeviceInfo {
  /** Model string from the PING reply (e.g. the --model passed at boot). */
  model: string;
  /** User-set network friendly name. */
  friendlyName: string;
  version: string;
  /** PING reply flags: bit 0 = remote auth disabled, bit 1 = touch disabled. */
  flags: number;
  /** Framebuffer resolution reported by the device (falls back to 1280x720). */
  width: number;
  height: number;
}

export type TouchEvent = 0 | 1 | 2; // down | move | up

/**
 * Persistent control connection to one MFD. Construct, `connect()` (runs the
 * handshake and populates `buttons`/`info`), then send touch/key events.
 */
export class ControlClient {
  private _transport = new TcpTransport();
  private _connected = false;

  /** Reassembly buffer for the length-prefixed inbound stream. */
  private _rx = new Uint8Array(0);
  /** Queue of complete frame payloads (bytes after the 2-byte length prefix). */
  private _frames: Uint8Array[] = [];
  /** Pending reader waiting for the next frame. */
  private _waiter: ((frame: Uint8Array) => void) | null = null;
  private _waitReject: ((err: unknown) => void) | null = null;

  /** label -> keycode, populated by the PING reply. */
  readonly keycodes = new Map<string, number>();
  /** Ordered button list for the UI. */
  buttons: DeviceButton[] = [];
  info: DeviceInfo = {
    model: "",
    friendlyName: "",
    version: "",
    flags: 0,
    width: 1280,
    height: 720,
  };
  /** Display lock state from LOCK STATUS (0x0006); touches are ignored while locked. */
  locked = false;

  private readonly host: string;
  private readonly mac: string;
  private readonly clientName: string;
  private readonly port: number;

  constructor(host: string, mac: string, clientName = "iPad", port = REMOTECONTROLD_PORT) {
    this.host = host;
    this.mac = mac;
    this.clientName = clientName;
    this.port = port;
  }

  /** Connect + run PING/AUTH handshake. Resolves once the device is ready for events. */
  async connect(): Promise<void> {
    await this._transport.connect(this.host, this.port);
    this._transport.listen(
      (chunk) => this._onData(chunk),
      () => this._fail(new Error("control connection closed")),
      (err) => this._fail(err),
    );
    this._connected = true;

    // 1. PING -> 2. PING REPLY
    await this._transport.write(PING_PACKET);
    const reply = await this._readFrame();
    this._parsePingReply(reply);

    // 3. AUTH -> 4. AUTH RESULT (LOCK STATUS frames are consumed in _deliver)
    await this._transport.write(this._buildAuthPacket());
    const ack = await this._readFrame();
    const opcode = (ack[0] << 8) | ack[1];
    if (opcode !== OP_AUTH_ACK) {
      throw new Error(`control: unexpected auth response opcode 0x${opcode.toString(16)}`);
    }
    // opcode(2) client id(6) result(1)
    if (ack.length >= 9 && ack[8] !== 1) {
      throw new Error("control: authorisation denied by the MFD");
    }
  }

  /** Send a touch event. x/y are absolute device pixels (caller clamps to coded res). */
  sendTouch(x: number, y: number, event: TouchEvent): Promise<void> {
    const payload = new Uint8Array(12);
    const dv = new DataView(payload.buffer);
    dv.setUint16(0, OP_TOUCH, false);
    dv.setUint32(2, this._timestamp(), false);
    dv.setUint16(6, x & 0xffff, false);
    dv.setUint16(8, y & 0xffff, false);
    dv.setUint8(10, event);
    dv.setUint8(11, 1); // touch_count
    return this._send(payload);
  }

  /** Send a single key event (press=1, release=0). */
  sendKey(keycode: number, press: 0 | 1): Promise<void> {
    const payload = new Uint8Array(10);
    const dv = new DataView(payload.buffer);
    dv.setUint16(0, OP_KEY, false);
    dv.setUint32(2, keycode >>> 0, false);
    dv.setUint32(6, press, false);
    return this._send(payload);
  }

  /** Press a button by its function label (sends press then release). */
  async pressButton(label: string): Promise<void> {
    const keycode = this._keycodeFor(label);
    await this.sendKey(keycode, 1);
    await this.sendKey(keycode, 0);
  }

  /** Key down by label. Pair with buttonUp(); the hold time drives long-press. */
  buttonDown(label: string): Promise<void> {
    return this.sendKey(this._keycodeFor(label), 1);
  }

  /** Key up by label. */
  buttonUp(label: string): Promise<void> {
    return this.sendKey(this._keycodeFor(label), 0);
  }

  private _keycodeFor(label: string): number {
    const keycode = this.keycodes.get(label);
    if (keycode === undefined) throw new Error(`control: unknown button "${label}"`);
    return keycode;
  }

  close(): void {
    this._connected = false;
    this._transport.close();
  }

  // --- internals ----------------------------------------------------------

  /** Length-prefix a payload and write it. */
  private _send(payload: Uint8Array): Promise<void> {
    const frame = new Uint8Array(2 + payload.length);
    new DataView(frame.buffer).setUint16(0, payload.length, false);
    frame.set(payload, 2);
    return this._transport.write(frame);
  }

  /** Monotonic millisecond timestamp, wrapped to uint32 (mirrors int(monotonic*1000)). */
  private _timestamp(): number {
    return Math.round(performance.now()) >>> 0;
  }

  private _buildAuthPacket(): Uint8Array {
    const mac = this.mac.replace(/:/g, "");
    if (mac.length !== 12) throw new Error("control: MAC must be 6 bytes (e.g. 00:11:22:33:44:55)");
    const payload = new Uint8Array(40);
    const dv = new DataView(payload.buffer);
    dv.setUint16(0, OP_AUTH, false);
    for (let i = 0; i < 6; i++) payload[2 + i] = parseInt(mac.slice(i * 2, i * 2 + 2), 16);
    // client name: null-padded ASCII into the 32-byte field at offset 8.
    const name = this.clientName.slice(0, 32);
    for (let i = 0; i < name.length; i++) payload[8 + i] = name.charCodeAt(i) & 0x7f;
    return this._frame(payload);
  }

  /** Length-prefix without writing (for packets we build whole). */
  private _frame(payload: Uint8Array): Uint8Array {
    const out = new Uint8Array(2 + payload.length);
    new DataView(out.buffer).setUint16(0, payload.length, false);
    out.set(payload, 2);
    return out;
  }

  /**
   * Parse the PING reply. `frame` is the payload AFTER the 2-byte length prefix:
   *   0 opcode(2) | 2 ping id(4) | 6 reserved(1) | 7 model(32) |
   *   39 friendly name(32) | 71 firmware version(16) | 87 flags(u32) |
   *   91 count(u32) | 95 count x {u32 button index, u32 linux keycode} |
   *   then u16 x px, u16 y px, u16 x mm, u16 y mm.
   * See docs/reference/messages.md#0x0002-ping_reply.
   */
  private _parsePingReply(frame: Uint8Array): void {
    const dv = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
    const model = decodeAscii(frame, 7, 32);
    const friendlyName = decodeAscii(frame, 39, 32);
    const version = decodeAscii(frame, 71, 16);
    const flags = frame.length >= 91 ? dv.getUint32(87, false) : 0;

    const count = frame.length >= 95 ? dv.getUint32(91, false) : 0;
    const seen = new Set<number>();
    for (let i = 0; i < count && 95 + i * 8 + 8 <= frame.length; i++) {
      const off = 95 + i * 8;
      const btnIndex = dv.getUint32(off, false);
      const keycode = dv.getUint32(off + 4, false);
      const def = BUTTON_MAP[btnIndex];
      if (def && !seen.has(btnIndex)) {
        seen.add(btnIndex);
        this.keycodes.set(def.label, keycode);
        this.buttons.push({ index: btnIndex, label: def.label, keycode, reported: true });
      }
    }
    // Buttons the device did not report still inject when the display is
    // unlocked (the display does not check KEY against its table). Offer them with
    // the default key codes, flagged so the UI can mark them as untested.
    for (const [idx, def] of Object.entries(BUTTON_MAP)) {
      const index = Number(idx);
      if (seen.has(index) || this.keycodes.has(def.label)) continue;
      this.keycodes.set(def.label, def.keycode);
      this.buttons.push({ index, label: def.label, keycode: def.keycode, reported: false });
    }

    let width = 1280;
    let height = 720;
    const resOff = 95 + count * 8;
    if (frame.length >= resOff + 4) {
      width = dv.getUint16(resOff, false);
      height = dv.getUint16(resOff + 2, false);
    }
    this.info = { model, friendlyName, version, flags, width, height };
  }

  /** LOCK STATUS: opcode(2) locked(u8) count(u32) count x u32 bypass button index. */
  private _parseLockStatus(frame: Uint8Array): void {
    if (frame.length >= 3) this.locked = frame[2] !== 0;
  }

  // --- framed read pump ---------------------------------------------------

  private _onData(chunk: Uint8Array): void {
    // Append to the reassembly buffer.
    const merged = new Uint8Array(this._rx.length + chunk.length);
    merged.set(this._rx, 0);
    merged.set(chunk, this._rx.length);
    this._rx = merged;

    // Extract every complete [uint16 len][payload] frame.
    while (this._rx.length >= 2) {
      const len = (this._rx[0] << 8) | this._rx[1];
      if (this._rx.length < 2 + len) break; // partial frame; wait for more
      const payload = this._rx.slice(2, 2 + len);
      this._rx = this._rx.slice(2 + len);
      this._deliver(payload);
    }
  }

  private _deliver(frame: Uint8Array): void {
    // LOCK STATUS can arrive before AUTH RESULT or at any time later; it is
    // state, not a reply, so it never satisfies a pending read.
    if (frame.length >= 2 && ((frame[0] << 8) | frame[1]) === OP_LOCK_STATUS) {
      this._parseLockStatus(frame);
      return;
    }
    if (this._waiter) {
      const resolve = this._waiter;
      this._waiter = null;
      this._waitReject = null;
      resolve(frame);
    } else {
      this._frames.push(frame);
    }
  }

  /** Await the next complete frame payload (opcode-prefixed). */
  private _readFrame(): Promise<Uint8Array> {
    const queued = this._frames.shift();
    if (queued) return Promise.resolve(queued);
    return new Promise((resolve, reject) => {
      this._waiter = resolve;
      this._waitReject = reject;
    });
  }

  private _fail(err: unknown): void {
    if (this._waitReject) {
      const reject = this._waitReject;
      this._waiter = null;
      this._waitReject = null;
      reject(err);
    }
  }
}

function decodeAscii(buf: Uint8Array, offset: number, maxLen: number): string {
  let end = offset;
  const limit = Math.min(offset + maxLen, buf.length);
  while (end < limit && buf[end] !== 0) end++;
  return new TextDecoder("ascii").decode(buf.subarray(offset, end));
}

/**
 * The WebSocket to the relay: reconnects, keeps the last `session`, numbers requests and
 * matches `action_result`s, and tracks which repeating controls are held so each
 * `hold_start` gets exactly one `hold_end`.
 */

import type {
  ActionId,
  ActionMessage,
  ClientMessage,
  ConfigMessage,
  DpadDirection,
  ServerMessage,
  SessionMessage,
} from "@nos-mirror/protocol";
import type { Link } from "./status.ts";

export interface ClientEvents {
  /** The link or the session changed. */
  state(link: Link, session: SessionMessage | null): void;
  config(msg: ConfigMessage): void;
  video(frame: ArrayBuffer): void;
  /** The relay refused an action or hold. */
  rejected(id: ActionId, reason: string): void;
}

/** The parts of the browser's WebSocket the client uses, so tests can pass a fake. */
export interface SocketLike {
  binaryType: string;
  readonly readyState: number;
  send(data: string): void;
  close(): void;
  onopen: ((ev: Event) => void) | null;
  onclose: ((ev: CloseEvent) => void) | null;
  onmessage: ((ev: MessageEvent) => void) | null;
}

export type SocketFactory = (url: string) => SocketLike;

const OPEN = 1;
/** Wait before each reconnect attempt; the last value repeats. */
export const RETRY_MS = [500, 1000, 2000, 4000, 5000] as const;

export type ActionExtra = Pick<ActionMessage, "delta" | "dir" | "value">;

export class RelayClient {
  private socket: SocketLike | null = null;
  private link: Link = "connecting";
  private nextReqId = 1;
  private readonly pending = new Map<number, ActionId>();
  private readonly held = new Set<ActionId>();
  private attempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;
  private readonly url: string;
  private readonly events: ClientEvents;
  private readonly open: SocketFactory;

  constructor(url: string, events: ClientEvents, open: SocketFactory = (u) => new WebSocket(u)) {
    this.url = url;
    this.events = events;
    this.open = open;
  }

  start(): void {
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.endAllHolds();
    const s = this.socket;
    this.socket = null;
    if (s) {
      s.onclose = null;
      s.close();
    }
  }

  /** Send one action. Returns its reqId, or null when the socket is not open. */
  action(id: ActionId, extra: ActionExtra = {}): number | null {
    const reqId = this.nextReqId++;
    if (!this.send({ type: "action", reqId, id, ...extra })) return null;
    this.pending.set(reqId, id);
    return reqId;
  }

  /** Start repeating `id` until `holdEnd`. A second start while held is ignored. */
  holdStart(id: ActionId, dir?: DpadDirection): number | null {
    if (this.held.has(id)) return null;
    const reqId = this.nextReqId++;
    const msg: ClientMessage =
      dir === undefined
        ? { type: "hold_start", reqId, id }
        : { type: "hold_start", reqId, id, dir };
    if (!this.send(msg)) return null;
    this.pending.set(reqId, id);
    this.held.add(id);
    return reqId;
  }

  /** End a hold. Does nothing if `id` is not held, so callers may call it from every release path. */
  holdEnd(id: ActionId): void {
    if (!this.held.delete(id)) return;
    this.send({ type: "hold_end", id });
  }

  /** End every hold; for window blur and unmount. */
  endAllHolds(): void {
    for (const id of [...this.held]) this.holdEnd(id);
  }

  isHeld(id: ActionId): boolean {
    return this.held.has(id);
  }

  touch(x: number, y: number, e: 0 | 1 | 2): void {
    this.send({ type: "touch", x, y, e });
  }

  private send(msg: ClientMessage): boolean {
    const s = this.socket;
    if (!s || s.readyState !== OPEN) return false;
    s.send(JSON.stringify(msg));
    return true;
  }

  private setState(link: Link, session: SessionMessage | null): void {
    this.link = link;
    this.events.state(link, session);
  }

  private connect(): void {
    this.retryTimer = null;
    const s = this.open(this.url);
    s.binaryType = "arraybuffer";
    this.socket = s;
    this.setState(this.attempt === 0 ? "connecting" : "retrying", null);
    s.onopen = () => {
      this.attempt = 0;
      this.setState("open", null);
    };
    s.onmessage = (ev) => {
      if (typeof ev.data === "string") this.onText(ev.data);
      else if (ev.data instanceof ArrayBuffer) this.events.video(ev.data);
    };
    s.onclose = () => {
      this.socket = null;
      this.pending.clear();
      this.held.clear();
      this.setState("retrying", null);
      if (this.stopped) return;
      const wait = RETRY_MS[Math.min(this.attempt, RETRY_MS.length - 1)];
      this.attempt++;
      this.retryTimer = setTimeout(() => this.connect(), wait);
    };
  }

  private onText(text: string): void {
    let msg: ServerMessage;
    try {
      msg = JSON.parse(text) as ServerMessage;
    } catch {
      return;
    }
    switch (msg.type) {
      case "session":
        this.setState(this.link, msg);
        break;
      case "config":
        this.events.config(msg);
        break;
      case "action_result": {
        const id = this.pending.get(msg.reqId);
        this.pending.delete(msg.reqId);
        if (msg.status === "rejected" && id) {
          this.held.delete(id);
          this.events.rejected(id, msg.reason);
        }
        break;
      }
    }
  }
}

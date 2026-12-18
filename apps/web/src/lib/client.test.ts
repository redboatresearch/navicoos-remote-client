import type { ClientMessage } from "@nos-mirror/protocol";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { type ClientEvents, RETRY_MS, RelayClient, type SocketLike } from "./client.ts";

class FakeSocket implements SocketLike {
  binaryType = "blob";
  readyState = 0;
  sent: ClientMessage[] = [];
  onopen: SocketLike["onopen"] = null;
  onclose: SocketLike["onclose"] = null;
  onmessage: SocketLike["onmessage"] = null;
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.readyState = 3;
  }
  open() {
    this.readyState = 1;
    this.onopen?.(new Event("open"));
  }
  drop() {
    this.readyState = 3;
    this.onclose?.({} as CloseEvent);
  }
  receive(msg: object) {
    this.onmessage?.({ data: JSON.stringify(msg) } as MessageEvent);
  }
}

let sockets: FakeSocket[];
let events: { [K in keyof ClientEvents]: ReturnType<typeof vi.fn> };
let client: RelayClient;
const sock = () => sockets.at(-1) as FakeSocket;

beforeEach(() => {
  vi.useFakeTimers();
  sockets = [];
  events = { state: vi.fn(), config: vi.fn(), video: vi.fn(), rejected: vi.fn() };
  client = new RelayClient("ws://x/ws", events as unknown as ClientEvents, () => {
    const s = new FakeSocket();
    sockets.push(s);
    return s;
  });
  client.start();
});
afterEach(() => {
  client.stop();
  vi.useRealTimers();
});

describe("connection", () => {
  test("reports connecting, then open with no session, then the session", () => {
    expect(events.state).toHaveBeenLastCalledWith("connecting", null);
    sock().open();
    expect(events.state).toHaveBeenLastCalledWith("open", null);
    const session = { type: "session", relay: "authorizing" };
    sock().receive(session);
    expect(events.state).toHaveBeenLastCalledWith("open", session);
  });
  test("a closed socket clears the session and retries with backoff", () => {
    sock().open();
    sock().receive({ type: "session", relay: "connected" });
    sock().drop();
    expect(events.state).toHaveBeenLastCalledWith("retrying", null);
    expect(sockets).toHaveLength(1);
    vi.advanceTimersByTime(RETRY_MS[0]);
    expect(sockets).toHaveLength(2);
    expect(events.state).toHaveBeenLastCalledWith("retrying", null);
    sock().drop();
    vi.advanceTimersByTime(RETRY_MS[0]);
    expect(sockets).toHaveLength(2);
    vi.advanceTimersByTime(RETRY_MS[1] - RETRY_MS[0]);
    expect(sockets).toHaveLength(3);
  });
  test("passes config and video frames on", () => {
    sock().open();
    sock().receive({ type: "config", codec: "avc1.4d401f", sps: [], pps: [] });
    expect(events.config).toHaveBeenCalledOnce();
    const frame = new ArrayBuffer(12);
    sock().onmessage?.({ data: frame } as MessageEvent);
    expect(events.video).toHaveBeenCalledWith(frame);
  });
});

describe("requests", () => {
  test("reqIds are numbers, unique and increasing", () => {
    sock().open();
    const a = client.action("menu");
    const b = client.action("cancel");
    const c = client.holdStart("zoom_in");
    expect([a, b, c]).toEqual([1, 2, 3]);
    expect(sock().sent).toEqual([
      { type: "action", reqId: 1, id: "menu" },
      { type: "action", reqId: 2, id: "cancel" },
      { type: "hold_start", reqId: 3, id: "zoom_in" },
    ]);
  });
  test("nothing is sent while the socket is not open", () => {
    expect(client.action("menu")).toBeNull();
    expect(client.holdStart("zoom_in")).toBeNull();
    expect(client.isHeld("zoom_in")).toBe(false);
  });
  test("a rejection is reported with the action it answers; sent is silent", () => {
    sock().open();
    client.action("menu");
    client.action("mark");
    sock().receive({ type: "action_result", reqId: 1, status: "sent" });
    sock().receive({ type: "action_result", reqId: 2, status: "rejected", reason: "mfd_locked" });
    expect(events.rejected).toHaveBeenCalledOnce();
    expect(events.rejected).toHaveBeenCalledWith("mark", "mfd_locked");
  });
  test("touch is sent as is", () => {
    sock().open();
    client.touch(1220, 22, 0);
    expect(sock().sent).toEqual([{ type: "touch", x: 1220, y: 22, e: 0 }]);
  });
});

describe("holds", () => {
  test("each hold_start gets exactly one hold_end", () => {
    sock().open();
    client.holdStart("zoom_in");
    client.holdStart("zoom_in"); // a second press while held is ignored
    client.holdEnd("zoom_in");
    client.holdEnd("zoom_in"); // release, cancel and lost capture may all fire
    expect(sock().sent.map((m) => m.type)).toEqual(["hold_start", "hold_end"]);
  });
  test("hold_end without a hold sends nothing", () => {
    sock().open();
    client.holdEnd("zoom_out");
    expect(sock().sent).toEqual([]);
  });
  test("endAllHolds releases every held control (window blur)", () => {
    sock().open();
    client.holdStart("zoom_in");
    client.holdStart("dpad_move", "up");
    client.endAllHolds();
    expect(sock().sent.slice(2)).toEqual([
      { type: "hold_end", id: "zoom_in" },
      { type: "hold_end", id: "dpad_move" },
    ]);
    expect(client.isHeld("zoom_in")).toBe(false);
  });
  test("a rejected hold_start is no longer held", () => {
    sock().open();
    const reqId = client.holdStart("dpad_move", "left");
    sock().receive({ type: "action_result", reqId, status: "rejected", reason: "no_transport" });
    expect(client.isHeld("dpad_move")).toBe(false);
    client.holdEnd("dpad_move");
    expect(sock().sent).toHaveLength(1);
  });
  test("a dropped socket forgets holds; the relay ends them on close", () => {
    sock().open();
    client.holdStart("zoom_in");
    sock().drop();
    expect(client.isHeld("zoom_in")).toBe(false);
  });
});

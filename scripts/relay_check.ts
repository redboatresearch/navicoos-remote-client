// relay_check.ts — drive a running relay the way the web client does.
//
// Connects to the relay's WebSocket, waits for a `session` message with the
// relay connected to the display, prints it, then sends one action and prints
// the `action_result`. With --then, sends a second action after a pause, for
// example to close the menu the first one opened.
//
// Usage:
//   node scripts/relay_check.ts [ws-url] [--action=menu] [--then=cancel] [--wait=3]
//   node scripts/relay_check.ts ws://127.0.0.1:8081/ws --action=menu --then=cancel
//
// Exits 0 when every action was sent, 1 otherwise.

import type { ActionId, ServerMessage, SessionMessage } from "../packages/protocol/src/index.ts";

const args = process.argv.slice(2);
const flag = (name: string, fallback: string) =>
  args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const url = args.find((a) => !a.startsWith("--")) ?? "ws://127.0.0.1:8081/ws";
const action = flag("action", "menu") as ActionId;
const then = flag("then", "") as ActionId | "";
const waitMs = Number(flag("wait", "3")) * 1000;
const TIMEOUT_MS = 30_000;

const ws = new WebSocket(url);
ws.binaryType = "arraybuffer";
let video = 0;
let nextReqId = 1;
const pending = new Map<number, (ok: boolean) => void>();
let resolveSession: (s: SessionMessage) => void;
const connected = new Promise<SessionMessage>((resolve) => {
  resolveSession = resolve;
});

ws.addEventListener("message", (ev) => {
  if (typeof ev.data !== "string") {
    video++;
    return;
  }
  const msg = JSON.parse(ev.data) as ServerMessage;
  if (msg.type === "config") console.log(`config: ${msg.codec}`);
  if (msg.type === "session") {
    console.log(`session: relay=${msg.relay} locked=${msg.mfd.locked}`);
    if (msg.relay === "connected") resolveSession(msg);
  }
  if (msg.type === "action_result") {
    console.log(
      `action_result ${msg.reqId}: ${msg.status}${msg.status === "rejected" ? ` (${msg.reason})` : ""}`,
    );
    pending.get(msg.reqId)?.(msg.status === "sent");
    pending.delete(msg.reqId);
  }
});
ws.addEventListener("close", () => {
  console.error("relay closed the connection");
  process.exit(1);
});

const send = (id: ActionId) =>
  new Promise<boolean>((resolve) => {
    const reqId = nextReqId++;
    pending.set(reqId, resolve);
    console.log(`action ${reqId}: ${id}`);
    ws.send(JSON.stringify({ type: "action", reqId, id }));
  });

const timeout = setTimeout(() => {
  console.error(`no connected session within ${TIMEOUT_MS / 1000} s`);
  process.exit(1);
}, TIMEOUT_MS);

const session = await connected;
clearTimeout(timeout);
const { mfd, actions } = session;
console.log(`display: ${mfd.model} "${mfd.friendlyName}" ${mfd.codedWidth}x${mfd.codedHeight}`);
for (const [id, state] of Object.entries(actions)) {
  const note = state.available ? "available" : `unavailable: ${state.reason}`;
  console.log(
    `  ${id.padEnd(16)} ${state.via.padEnd(8)} ${state.reported ? "reported" : "        "} ${note}`,
  );
}

let ok = await send(action);
if (then) {
  await new Promise((r) => setTimeout(r, waitMs));
  ok = (await send(then)) && ok;
}
await new Promise((r) => setTimeout(r, 500));
console.log(`video frames received: ${video}`);
ws.close();
process.exit(ok ? 0 : 1);

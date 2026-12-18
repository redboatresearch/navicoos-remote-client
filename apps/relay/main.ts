// Relay entry point: serves apps/web/dist and /ws; one RtspClient and ControlClient per WebSocket.

import { readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import os from "node:os";
import type { ClientMessage, RelayState, ServerMessage } from "@nos-mirror/protocol";
import type { StreamConfig } from "@nos-mirror/rtsp";
import { ControlClient, RtspClient } from "@nos-mirror/rtsp";
import { WebSocket, WebSocketServer } from "ws";
import { encodeFrame, FrameGate, makeToMicros } from "./frames.ts";
import { KeyRunner } from "./keys.ts";
import { ParamSets } from "./params.ts";
import {
  buildSession,
  type LinkState,
  PLANS,
  parseClientMessage,
  unavailableReason,
} from "./session.ts";
import { serveStatic, WEB_DIST } from "./static.ts";

const args = process.argv.slice(2);
const IP = args[0] ?? "192.168.0.1";
// Client MAC for the 6633 AUTH handshake, argv[1].
const CLIENT_ID = args[1] ?? "00:11:22:33:44:55";
// RTSP port, argv[2]. A real MFD serves 554; a forwarded one may not.
const RTSP_PORT = Number(args[2] ?? 554);
const STREAM_PATH = "/screenmirror";
// Port this relay serves the app and its WebSocket on, argv[3].
const LISTEN_PORT = Number(args[3] ?? 8080);

/** Seconds between attempts to reopen a lost or refused control connection. */
const CONTROL_RETRY_MS = 5000;

/** One browser connection: drive RTSP video and the control channel for it. */
function handleSocket(socket: WebSocket): void {
  const client = new RtspClient(IP, RTSP_PORT, STREAM_PATH);
  // Without a listener an "error" event would crash the process.
  client.on("error", (err: Error) => console.warn(`[relay] rtsp: ${err.message}`));
  let control: ControlClient | null = null;
  // Nothing is sent about the link until the display has answered PING or the
  // control connection has failed; until then there is nothing true to say.
  let relay: RelayState | null = null;
  let retryTimer: NodeJS.Timeout | null = null;
  let closed = false;

  const keys = new KeyRunner((keycode, press) => {
    if (!control) return Promise.reject(new Error("no control connection"));
    return control.sendKey(keycode, press);
  });

  const send = (msg: ServerMessage) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg));
  };

  const link = (state: RelayState): LinkState => {
    const info = control?.info;
    return {
      relay: state,
      mfd: {
        model: info?.model ?? "",
        friendlyName: info?.friendlyName ?? "",
        codedWidth: info?.width ?? 1280,
        codedHeight: info?.height ?? 720,
        locked: control?.locked ?? false,
        touchDisabled: control?.touchDisabled ?? false,
      },
      reportedButtons: new Set(control?.buttons.filter((b) => b.reported).map((b) => b.index)),
      lockBypass: new Set(control?.lockBypass),
    };
  };

  // The link as last published; client messages are checked against it.
  let state = link("authorizing");
  const publish = (r: RelayState) => {
    relay = r;
    state = link(r);
    send(buildSession(state));
  };

  const reject = (reqId: number, reason: string) =>
    send({ type: "action_result", reqId, status: "rejected", reason });

  const scheduleRetry = () => {
    if (closed || retryTimer) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      connectControl();
    }, CONTROL_RETRY_MS);
  };

  // A control failure never takes down the (already working) video.
  const connectControl = async () => {
    const c = new ControlClient(IP, CLIENT_ID);
    control = c;
    c.onChange = () => publish(relay === "connected" ? "connected" : "authorizing");
    const lost = (what: string, err: unknown) => {
      if (control !== c || closed) return;
      console.error(`[relay] control ${what}:`, err);
      publish("video-only");
      scheduleRetry();
    };
    c.onClose = (err) => lost("connection lost", err);
    try {
      await c.connect();
    } catch (err) {
      c.close();
      return lost("connect failed (video unaffected)", err);
    }
    if (closed) return c.close();
    publish("connected");
    console.log(
      `[relay] control ready: ${c.info.friendlyName} (${c.info.model}, fw ${c.info.version}), ` +
        `${c.buttons.filter((b) => b.reported).length} buttons reported, ${c.info.width}x${c.info.height}`,
    );
  };

  const onMessage = (msg: ClientMessage) => {
    switch (msg.type) {
      case "action":
      case "hold_start": {
        const plan = PLANS[msg.id];
        const reason = unavailableReason(msg.id, state);
        if (reason) return reject(msg.reqId, reason);
        if (plan.kind !== "key") return reject(msg.reqId, "use_touch_message");
        if (msg.type === "hold_start" && !plan.repeats) return reject(msg.reqId, "not_repeatable");
        const keycode = control?.buttonByIndex(plan.index)?.keycode;
        if (keycode === undefined) return reject(msg.reqId, "unknown_button");
        const press =
          msg.type === "hold_start"
            ? keys.startHold(msg.id, keycode, plan.holdMs)
            : keys.press(keycode, plan.holdMs);
        press.written.then(
          () => send({ type: "action_result", reqId: msg.reqId, status: "sent" }),
          () => reject(msg.reqId, "send_failed"),
        );
        return;
      }
      case "hold_end":
        return keys.endHold(msg.id);
      case "touch": {
        if (unavailableReason("touch", state) || !control) return;
        const x = Math.max(0, Math.min(state.mfd.codedWidth - 1, Math.round(msg.x)));
        const y = Math.max(0, Math.min(state.mfd.codedHeight - 1, Math.round(msg.y)));
        control.sendTouch(x, y, msg.e).catch((err) => console.error("[relay] touch failed:", err));
        return;
      }
    }
  };

  // ws hands over an already-open socket, so this runs at once rather than
  // on an "open" event.
  const onOpen = async () => {
    const toMicros = makeToMicros();
    const gate = new FrameGate((msg) => console.log(`[relay] ${msg}`));
    let started = false;
    // Parameter sets for the decoder: the SDP's, then whatever the stream carries in band.
    let params: ParamSets | null = null;
    // Set from the SDP when connect() resolves, before any access unit.
    let clockRate = 90000;

    try {
      client.onAccessUnit = (
        nals: Uint8Array[],
        meta: { marker: boolean; timestamp: number; isKeyframe: boolean },
      ) => {
        if (!params || socket.readyState !== WebSocket.OPEN) return;
        // A new or changed SPS/PPS goes to the browser before the frame that carries it.
        params.observe(nals);
        const cfg = params.take();
        if (cfg) send(cfg);
        // Nothing decodes until the browser has a config; then wait for the first keyframe.
        if (!params.ready) return;
        if (!started) {
          if (!meta.isKeyframe) return;
          started = true;
        }

        const micros = toMicros(meta.timestamp, clockRate);
        if (!gate.admit(socket.bufferedAmount, meta.isKeyframe)) return;
        const frame = encodeFrame(nals, meta.isKeyframe, micros);
        if (frame) socket.send(frame);
      };

      // The client's default transport, RTP interleaved on the RTSP socket: one TCP
      // connection, nothing for a firewall or NAT to block, and some RTSP servers refuse UDP.
      const config: StreamConfig = await client.connect();
      clockRate = config.clockRate;

      // Send the codec config first if the SDP had the parameter sets; otherwise it goes
      // out with the first keyframe that carries them.
      params = new ParamSets(config.sps, config.pps);
      const cfg = params.take();
      if (cfg) send(cfg);
    } catch (err) {
      console.error("[relay] connection error:", err);
      socket.close(1011, "relay error");
      return;
    }

    connectControl();
  };

  // Text frames only; ws delivers them as a Buffer flagged isBinary=false.
  socket.on("message", (data, isBinary) => {
    if (isBinary) return;
    let value: unknown;
    try {
      value = JSON.parse(data.toString());
    } catch {
      return;
    }
    const msg = parseClientMessage(value);
    if (msg) onMessage(msg);
  });

  socket.on("close", async () => {
    closed = true;
    if (retryTimer) clearTimeout(retryTimer);
    client.close();
    // Release any key still down before the control connection goes.
    await keys.close();
    control?.close();
  });
  // Without a listener an "error" event would crash the process; "close"
  // follows it and does the cleanup.
  socket.on("error", () => {});

  onOpen();
}

/** HTTP requests: the built web app. A throw or rejection becomes a 500. */
export function handleRequest(req: http.IncomingMessage, res: http.ServerResponse): void {
  serveStatic(WEB_DIST, req, res).catch((err) => {
    console.error(err);
    if (!res.headersSent) res.writeHead(500, { "Content-Type": "text/plain;charset=UTF-8" });
    res.end("Internal Server Error");
  });
}

/** Certificate and key for HTTPS from RELAY_CERT and RELAY_KEY, or null for plain HTTP. */
function tlsOptions(): { cert: Buffer; key: Buffer } | null {
  const { RELAY_CERT: cert, RELAY_KEY: key } = process.env;
  if (!cert && !key) return null;
  if (!cert || !key) {
    console.error("Set both RELAY_CERT and RELAY_KEY for HTTPS, or neither for plain HTTP.");
    process.exit(1);
  }
  try {
    return { cert: readFileSync(cert), key: readFileSync(key) };
  } catch (err) {
    console.error(`Cannot read the certificate or key: ${(err as Error).message}`);
    process.exit(1);
  }
}

/** Addresses a phone or tablet on the LAN could use to reach this machine. */
function lanAddresses(): string[] {
  return Object.values(os.networkInterfaces())
    .flat()
    .flatMap((a) => (a && a.family === "IPv4" && !a.internal ? [a.address] : []));
}

if (import.meta.main) {
  const tls = tlsOptions();
  const wss = new WebSocketServer({ noServer: true });

  // Only a websocket upgrade goes to "upgrade"; any other Upgrade header is
  // served as ordinary HTTP.
  const options = {
    shouldUpgradeCallback: (req: http.IncomingMessage) => req.headers.upgrade === "websocket",
  };
  const server = tls
    ? https.createServer({ ...options, ...tls }, handleRequest)
    : http.createServer(options, handleRequest);

  // The app opens its WebSocket at /ws on the page's own origin.
  server.on("upgrade", (req, sock, head) => {
    if (new URL(req.url ?? "/", "http://localhost").pathname !== "/ws") {
      sock.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
      return;
    }
    wss.handleUpgrade(req, sock, head, handleSocket);
  });

  server.listen(LISTEN_PORT, "0.0.0.0", () => {
    const scheme = tls ? "https" : "http";
    console.log(`Relay for ${IP}, serving the app on ${scheme}://localhost:${LISTEN_PORT}/`);
    for (const a of lanAddresses()) console.log(`  on the LAN: ${scheme}://${a}:${LISTEN_PORT}/`);
    if (!tls) console.log("  (plain HTTP: video plays on localhost only; see README for HTTPS)");
  });
}

/**
 * App state as signals, and the one RelayClient. Components read the signals; the plain
 * modules in lib/ are wired in here and in the Stage component.
 */

import type {
  ActionId,
  ConfigMessage,
  DpadDirection,
  SessionMessage,
  UnavailableReason,
} from "@nos-mirror/protocol";
import { computed, signal } from "@preact/signals";
import { type KeyDef, LABELS } from "./lib/actions.ts";
import { type ActionExtra, RelayClient } from "./lib/client.ts";
import type { VideoSink } from "./lib/decoder.ts";
import { INITIAL_LAYOUT, type Regime, type RemoteLayout, type Size } from "./lib/layout.ts";
import type { Mode, Pad, Point } from "./lib/stage.ts";
import { connectionStatus, controlState, type Link, REASON_TEXT } from "./lib/status.ts";

export const link = signal<Link>("connecting");
export const session = signal<SessionMessage | null>(null);
/** A frame has been drawn since the socket opened. */
export const video = signal(false);
export const videoError = signal<string | null>(null);
/** Width / height of the picture as shown; from the decoded frame, else the session's coded size. */
export const aspect = signal(16 / 9);

/** The page is full screen (Fullscreen API). */
export const fullscreen = signal(false);

export const regime = signal<Regime>("desktop");
/** The host element's size, which the regime and the remote's arrangement follow. */
export const hostSize = signal<Size>({ width: innerWidth, height: innerHeight });
/** The main pointer is a finger, which needs bigger keys than a mouse. */
export const coarse = signal(false);
/** The box the remote is fitted into, measured; null while the remote is hidden. */
export const remoteBox = signal<Size | null>(null);
export const layout = signal<RemoteLayout>(INITIAL_LAYOUT);
export const mode = signal<Mode>("view");
export const pad = signal<Pad>("direct");

export const zoom = signal(1);
export const filled = signal(false);
export const pointer = signal<Point | null>(null);
export const pointerText = computed(() => {
  const p = pointer.value;
  return p ? `${p.x}, ${p.y}` : "–, –";
});
export const zoomText = computed(() => `${zoom.value.toFixed(1)}×`);

/** Remote keys whose hotkey is held down, so the key on screen shows it pressed. */
export const keyboardDown = signal<ReadonlySet<KeyDef>>(new Set());

/** A short message, e.g. a rejected action, shown briefly. */
export const notice = signal<{ text: string; seq: number } | null>(null);

export const status = computed(() => connectionStatus(link.value, session.value, video.value));

export function control(id: ActionId) {
  return controlState(link.value, session.value, id);
}

let sink: VideoSink | null = null;
let lastConfig: ConfigMessage | null = null;
let noticeSeq = 0;

export function showNotice(text: string): void {
  const seq = ++noticeSeq;
  notice.value = { text, seq };
  setTimeout(() => {
    if (notice.value?.seq === seq) notice.value = null;
  }, 2500);
}

/** The Stage attaches its decoder here; it gets the last config straight away. */
export function attachSink(s: VideoSink | null): void {
  sink = s;
  if (s && lastConfig) s.configure(lastConfig);
}

function wsUrl(): string {
  const scheme = location.protocol === "https:" ? "wss" : "ws";
  return `${scheme}://${location.host}/ws`;
}

export const client = new RelayClient(wsUrl(), {
  state(l, s) {
    if (l !== "open") video.value = false;
    link.value = l;
    session.value = s;
    if (s && !video.value) aspect.value = s.mfd.codedWidth / s.mfd.codedHeight;
  },
  config(msg) {
    lastConfig = msg;
    videoError.value = null;
    sink?.configure(msg);
  },
  video(frame) {
    sink?.push(frame);
  },
  rejected(id, reason) {
    const text = REASON_TEXT[reason as UnavailableReason] ?? reason.replace(/[_-]/g, " ");
    showNotice(`${LABELS[id]}: ${text}`);
  },
});

/** Remote keys go through these: nothing is sent in Lock or when the control is not ready. */
export const remote = {
  action(id: ActionId, extra?: ActionExtra): void {
    if (mode.value === "lock" || control(id).kind !== "ready") return;
    client.action(id, extra);
  },
  holdStart(id: ActionId, dir?: DpadDirection): void {
    if (mode.value === "lock" || control(id).kind !== "ready") return;
    client.holdStart(id, dir);
  },
  holdEnd(id: ActionId): void {
    client.holdEnd(id);
  },
};

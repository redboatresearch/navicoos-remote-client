/**
 * What the user should be told about the connection, and what each control can do now,
 * from the socket state, the relay's last `session` message and whether video is playing.
 */

import type { ActionId, SessionMessage, UnavailableReason } from "@nos-mirror/protocol";
import { KEYS, LABELS } from "./actions.ts";

/** The browser's own socket to the relay. `retrying` means closed, waiting to reconnect. */
export type Link = "connecting" | "open" | "retrying";

export type Tone = "ok" | "wait" | "warn" | "down";

export interface Status {
  readonly tone: Tone;
  /** A few words for the status bar. */
  readonly label: string;
  /** A sentence for the stage when something needs saying; null when all is normal. */
  readonly detail: string | null;
}

export function connectionStatus(
  link: Link,
  session: SessionMessage | null,
  video: boolean,
): Status {
  if (link === "connecting") {
    return { tone: "wait", label: "Connecting", detail: "Connecting to the relay…" };
  }
  if (link === "retrying") {
    return {
      tone: "down",
      label: "Relay offline",
      detail: "Lost the connection to the relay. Retrying…",
    };
  }
  if (!session) {
    return video
      ? { tone: "warn", label: "Video only", detail: "Video only. Controls are not available yet." }
      : { tone: "wait", label: "Waiting", detail: "Connected to the relay. Waiting for video…" };
  }
  switch (session.relay) {
    case "authorizing":
      return {
        tone: "wait",
        label: "Allow on display",
        detail: "Press Allow on the display to enable controls.",
      };
    case "video-only":
      return {
        tone: "warn",
        label: "Video only",
        detail: "Video only. The relay cannot reach the display's controls and keeps retrying.",
      };
    case "reconnecting":
      return {
        tone: "down",
        label: "Reconnecting",
        detail: "The relay lost the display. Reconnecting…",
      };
    case "disconnected":
      return {
        tone: "down",
        label: "Disconnected",
        detail: "The relay is not connected to the display.",
      };
    case "connected":
      if (session.mfd.locked) {
        return {
          tone: "warn",
          label: "Display locked",
          detail: lockedDetail(session),
        };
      }
      if (session.mfd.touchDisabled) {
        return { tone: "warn", label: "Touch off", detail: null };
      }
      return { tone: "ok", label: "Connected", detail: null };
  }
}

/** The remote's keys, by their short-press action; long presses share the key's lock state. */
const KEY_ACTIONS: readonly ActionId[] = [...new Set(Object.values(KEYS).map((k) => k.id))];

/** What still works on a locked display: the remote keys the session leaves available. */
function lockedDetail(session: SessionMessage): string {
  const names = KEY_ACTIONS.filter((id) => session.actions[id].available).map((id) => LABELS[id]);
  const last = names.pop();
  if (!last) return "The display is locked. Nothing works until it is unlocked.";
  if (names.length === 0) return `The display is locked. ${last} still works.`;
  return `The display is locked. ${names.join(", ")} and ${last} still work.`;
}

export const REASON_TEXT: Readonly<Record<UnavailableReason, string>> = {
  no_transport: "Not available over this relay's connection",
  mfd_locked: "The display is locked",
  touch_disabled: "Touch is turned off on the display",
  authorizing: "Waiting for Allow on the display",
  "video-only": "No control connection to the display",
  reconnecting: "Reconnecting to the display",
  disconnected: "Not connected to the display",
};

/**
 * - `ready`: works now.
 * - `disabled`: exists but cannot be used right now (locked, waiting, no session).
 * - `unavailable`: nothing on this relay can send it (`no_transport`); it will not start working by waiting.
 */
export type ControlKind = "ready" | "disabled" | "unavailable";

export interface ControlState {
  readonly kind: ControlKind;
  /** Why it is not ready; null when ready. */
  readonly reason: string | null;
  /** False: the display did not list this key. It may still work, so it stays usable. */
  readonly reported: boolean;
  /** Needs a deliberate press-and-hold in the UI before it is sent. */
  readonly guarded: boolean;
  /** Held, the relay repeats it; false until a session says so. */
  readonly repeats: boolean;
}

export function controlState(
  link: Link,
  session: SessionMessage | null,
  id: ActionId,
): ControlState {
  if (link !== "open" || !session) {
    return {
      kind: "disabled",
      reason: link === "open" ? "No session from the relay yet" : "Not connected to the relay",
      reported: true,
      guarded: false,
      repeats: false,
    };
  }
  const a = session.actions[id];
  const facts = { reported: a.reported, guarded: a.guard === "hold", repeats: a.repeats === true };
  if (a.available) return { kind: "ready", reason: null, ...facts };
  return {
    kind: a.reason === "no_transport" ? "unavailable" : "disabled",
    reason: REASON_TEXT[a.reason],
    ...facts,
  };
}

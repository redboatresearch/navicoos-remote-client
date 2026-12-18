/**
 * Wire types for the WebSocket between the browser and the relay.
 *
 * Every text frame is one JSON object discriminated by `type`.
 *
 * Every binary frame is one video access unit, relay to browser:
 *
 *   byte 0      flags; bit 0 set = keyframe
 *   bytes 1-8   presentation timestamp in microseconds, unsigned 64-bit big-endian
 *   bytes 9-    the access unit in AVCC framing (4-byte length before each NAL unit)
 *
 * The browser judges long presses and guards on its own clock and sends their own action
 * IDs; the relay owns all key timing.
 */

/**
 * Everything the browser can ask the display to do.
 *
 * Where a key does one thing on a short press and another on a long press,
 * each gets its own ID and the relay produces the long press:
 * `system_controls`/`power_off`, `goto`/`goto_direct`,
 * `wheelkey`/`wheelkey_alt`, `win_cycle`/`win_maximize`.
 *
 * STBY/AUTO is left out: it can engage an autopilot.
 */
export const ACTION_IDS = [
  "page",
  "menu",
  "zoom_in",
  "zoom_out",
  "system_controls",
  "power_off",
  "waypoint",
  "enter",
  "cancel",
  "mob_trigger",
  "goto",
  "goto_direct",
  "mark",
  "wheelkey",
  "wheelkey_alt",
  "touch",
  "rotary_step",
  "dpad_move",
  "win_cycle",
  "win_maximize",
  "text_input",
] as const;

export type ActionId = (typeof ACTION_IDS)[number];

/** Actions every client confirms with a deliberate press-and-hold, whatever the session says. */
export const GUARDED_ACTIONS: readonly ActionId[] = ["power_off", "mob_trigger"];

/** How the relay reaches the display: the remote-control TCP port, the NMEA 2000 bus, or a USB keyboard. */
export type Transport = "tcp6633" | "n2k" | "usb";

/** State of the relay's link to the display. `video-only` means video is up and the control connection is not. */
export type RelayState =
  "connected" | "authorizing" | "video-only" | "reconnecting" | "disconnected";

export const DPAD_DIRECTIONS = ["up", "down", "left", "right"] as const;
export type DpadDirection = (typeof DPAD_DIRECTIONS)[number];

/** Why an action cannot be sent now: no transport carries it, the display says no, or the relay is not connected. */
export type UnavailableReason =
  "no_transport" | "mfd_locked" | "touch_disabled" | Exclude<RelayState, "connected">;

export type ActionState = {
  readonly via: Transport;
  /** Whether the display listed this action's key in its own button table. Unreported keys may still work. */
  readonly reported: boolean;
  /**
   * `hold`: the UI must require a deliberate press-and-hold before sending. A UI
   * confirmation, not a security boundary: the relay cannot tell a hold from a script.
   * Clients guard `GUARDED_ACTIONS` whatever the session says; a session may add guards.
   */
  readonly guard?: "hold";
  /**
   * The relay repeats this action while it is held: send `hold_start`/`hold_end`, not `action`.
   * A `hold_start` for an action without it is rejected with `not_repeatable`.
   */
  readonly repeats?: true;
} & (
  | { readonly available: true }
  | { readonly available: false; readonly reason: UnavailableReason }
);

export interface MfdInfo {
  readonly model: string;
  readonly friendlyName: string;
  /** Size of the video and of the touch coordinate space, in display pixels. */
  readonly codedWidth: number;
  readonly codedHeight: number;
  /** While locked the display accepts only its lock-bypass keys; each `ActionState` says which. */
  readonly locked: boolean;
  readonly touchDisabled: boolean;
  readonly transports: readonly Transport[];
}

/** Relay to browser. Sent on connect and again whenever anything in it changes. Each one replaces the last. */
export interface SessionMessage {
  readonly type: "session";
  readonly relay: RelayState;
  readonly mfd: MfdInfo;
  readonly actions: Readonly<Record<ActionId, ActionState>>;
}

/**
 * Relay to browser. Answers one `action` or `hold_start`, matched by `reqId`.
 * `sent` means the relay wrote it to the transport; the display does not acknowledge keys.
 */
export type ActionResultMessage =
  | { readonly type: "action_result"; readonly reqId: number; readonly status: "sent" }
  | {
      readonly type: "action_result";
      readonly reqId: number;
      readonly status: "rejected";
      readonly reason: string;
    };

/**
 * Relay to browser. H.264 decoder configuration; sent before the first binary frame, and again
 * whenever the stream's parameter sets change.
 */
export interface ConfigMessage {
  readonly type: "config";
  /** WebCodecs codec string, e.g. `avc1.64001f`. */
  readonly codec: string;
  /** Sequence and picture parameter sets as byte arrays, without start codes. */
  readonly sps: readonly number[];
  readonly pps: readonly number[];
}

export type ServerMessage = SessionMessage | ActionResultMessage | ConfigMessage;

/** Browser to relay. One complete action; never used for `touch`. */
export interface ActionMessage {
  readonly type: "action";
  /** Chosen by the browser, unique per connection; echoed in the `action_result`. */
  readonly reqId: number;
  readonly id: ActionId;
  /** `rotary_step` only: detents, positive clockwise. */
  readonly delta?: number;
  /** `dpad_move` only. */
  readonly dir?: DpadDirection;
  /** `text_input` only. */
  readonly value?: string;
}

/**
 * Browser to relay. The user started holding a control whose `ActionState` has `repeats`.
 * The browser says start and stop; the relay paces the repeats. It stops at `hold_end`, its
 * own time limit (which bounds a lost `hold_end`), or the socket closing, whichever is first.
 */
export interface HoldStartMessage {
  readonly type: "hold_start";
  readonly reqId: number;
  readonly id: ActionId;
  /** `dpad_move` only. */
  readonly dir?: DpadDirection;
}

/** Browser to relay. Ends the hold on `id`. Not answered. */
export interface HoldEndMessage {
  readonly type: "hold_end";
  readonly id: ActionId;
}

/** Browser to relay. One touch point, in display pixels (see `MfdInfo.codedWidth`). Not answered. */
export interface TouchMessage {
  readonly type: "touch";
  readonly x: number;
  readonly y: number;
  /** 0 down, 1 move, 2 up. */
  readonly e: 0 | 1 | 2;
}

export type ClientMessage = ActionMessage | HoldStartMessage | HoldEndMessage | TouchMessage;

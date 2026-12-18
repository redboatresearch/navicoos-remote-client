// What the relay can do for each action, and the `session` message built from it.

import type {
  ActionId,
  ActionMessage,
  ActionState,
  ClientMessage,
  HoldEndMessage,
  HoldStartMessage,
  MfdInfo,
  RelayState,
  SessionMessage,
  TouchMessage,
  Transport,
  UnavailableReason,
} from "@nos-mirror/protocol";
import { ACTION_IDS, DPAD_DIRECTIONS, GUARDED_ACTIONS } from "@nos-mirror/protocol";

/**
 * How the relay produces an action.
 *
 * - `key`: press and release a 6633 button (`index`, 1-12) after `holdMs`.
 *   A long press is a longer `holdMs`; the display's own timers decide what it does.
 * - `touch`: the TOUCH message.
 * - `none`: needs a transport this relay does not have yet.
 *
 * `repeats`: held, it repeats (`hold_start`/`hold_end`); the session tells the browser.
 */
export type Plan =
  | {
      readonly kind: "key";
      readonly index: number;
      readonly holdMs: number;
      readonly repeats?: true;
    }
  | { readonly kind: "touch" }
  | { readonly kind: "none"; readonly via: Transport; readonly repeats?: true };

/** Short press: long enough for the display to see a separate down and up. */
export const TAP_MS = 100;
/** Long presses, held well past any likely threshold. */
export const LONG_PRESS_MS = 1500;
export const POWER_OFF_MS = 3000;
export const MOB_MS = 1500;

export const PLANS: Readonly<Record<ActionId, Plan>> = {
  page: { kind: "key", index: 0x01, holdMs: TAP_MS },
  menu: { kind: "key", index: 0x02, holdMs: TAP_MS },
  zoom_in: { kind: "key", index: 0x03, holdMs: TAP_MS, repeats: true },
  zoom_out: { kind: "key", index: 0x04, holdMs: TAP_MS, repeats: true },
  system_controls: { kind: "key", index: 0x05, holdMs: TAP_MS },
  power_off: { kind: "key", index: 0x05, holdMs: POWER_OFF_MS },
  waypoint: { kind: "key", index: 0x06, holdMs: TAP_MS },
  enter: { kind: "key", index: 0x07, holdMs: TAP_MS },
  cancel: { kind: "key", index: 0x08, holdMs: TAP_MS },
  mob_trigger: { kind: "key", index: 0x09, holdMs: MOB_MS },
  goto: { kind: "key", index: 0x0a, holdMs: TAP_MS },
  goto_direct: { kind: "key", index: 0x0a, holdMs: LONG_PRESS_MS },
  mark: { kind: "key", index: 0x0b, holdMs: TAP_MS },
  wheelkey: { kind: "key", index: 0x0c, holdMs: TAP_MS },
  wheelkey_alt: { kind: "key", index: 0x0c, holdMs: LONG_PRESS_MS },
  touch: { kind: "touch" },
  rotary_step: { kind: "none", via: "n2k" },
  dpad_move: { kind: "none", via: "n2k", repeats: true },
  win_cycle: { kind: "none", via: "n2k" },
  win_maximize: { kind: "none", via: "n2k" },
  text_input: { kind: "none", via: "usb" },
};

const GUARDED: ReadonlySet<ActionId> = new Set(GUARDED_ACTIONS);

/** What the relay knows about its link to the display. */
export interface LinkState {
  readonly relay: RelayState;
  readonly mfd: Omit<MfdInfo, "transports">;
  /** Button indices the display listed in its PING reply. */
  readonly reportedButtons: ReadonlySet<number>;
  /** Button indices that still work while the display is locked. */
  readonly lockBypass: ReadonlySet<number>;
}

/** Why `id` cannot be sent now, or `null` if it can. */
export function unavailableReason(id: ActionId, link: LinkState): UnavailableReason | null {
  const plan = PLANS[id];
  if (plan.kind === "none") return "no_transport";
  if (link.relay !== "connected") return link.relay;
  if (plan.kind === "touch") {
    if (link.mfd.touchDisabled) return "touch_disabled";
    if (link.mfd.locked) return "mfd_locked";
    return null;
  }
  if (link.mfd.locked && !link.lockBypass.has(plan.index)) return "mfd_locked";
  return null;
}

export function actionState(id: ActionId, link: LinkState): ActionState {
  const plan = PLANS[id];
  const via: Transport = plan.kind === "none" ? plan.via : "tcp6633";
  const reported =
    plan.kind === "key" ? link.reportedButtons.has(plan.index) : plan.kind === "touch";
  const facts = {
    via,
    reported,
    ...(GUARDED.has(id) ? { guard: "hold" as const } : {}),
    ...(plan.kind !== "touch" && plan.repeats ? { repeats: true as const } : {}),
  };
  const reason = unavailableReason(id, link);
  return reason === null ? { ...facts, available: true } : { ...facts, available: false, reason };
}

export function buildSession(link: LinkState): SessionMessage {
  const actions = Object.fromEntries(ACTION_IDS.map((id) => [id, actionState(id, link)]));
  return {
    type: "session",
    relay: link.relay,
    mfd: { ...link.mfd, transports: ["tcp6633"] },
    actions: actions as Record<ActionId, ActionState>,
  };
}

const ACTION_ID_SET: ReadonlySet<string> = new Set(ACTION_IDS);
const DIRS: ReadonlySet<string> = new Set(DPAD_DIRECTIONS);

/** Check a parsed JSON value against the browser-to-relay messages. Returns `null` if it is not one. */
export function parseClientMessage(value: unknown): ClientMessage | null {
  if (typeof value !== "object" || value === null) return null;
  const m = value as Record<string, unknown>;
  const isId = (v: unknown): v is ActionId => typeof v === "string" && ACTION_ID_SET.has(v);
  const isReqId = (v: unknown): v is number => Number.isSafeInteger(v);
  const dir = m.dir === undefined || (typeof m.dir === "string" && DIRS.has(m.dir));
  switch (m.type) {
    case "action":
      if (!isReqId(m.reqId) || !isId(m.id) || !dir) return null;
      if (m.delta !== undefined && !Number.isInteger(m.delta)) return null;
      if (m.value !== undefined && typeof m.value !== "string") return null;
      return m as unknown as ActionMessage;
    case "hold_start":
      return isReqId(m.reqId) && isId(m.id) && dir ? (m as unknown as HoldStartMessage) : null;
    case "hold_end":
      return isId(m.id) ? (m as unknown as HoldEndMessage) : null;
    case "touch":
      return Number.isFinite(m.x) && Number.isFinite(m.y) && (m.e === 0 || m.e === 1 || m.e === 2)
        ? (m as unknown as TouchMessage)
        : null;
    default:
      return null;
  }
}

/**
 * Screen regimes and where the remote goes. Pure; the app measures its host element
 * and passes the size in, so the layout follows the space the app has, not the device.
 */

export type Regime = "desktop" | "tablet" | "phone-land" | "phone-port";

/** `right` and `bottom` dock beside the stage and shrink it; `float` sits over it. */
export type Placement = "right" | "bottom" | "float";

export interface Size {
  readonly width: number;
  readonly height: number;
}

/**
 * The remote is one fixed shape in a unit u (a key is 4u, the rotary and arrow pad 9u, gaps
 * and the outer margin 1u), laid out three ways. This is each arrangement's size in u: CSS
 * sizes the dock and scales the remote from it, and has the matching grid templates.
 */
export const ARRANGEMENTS = {
  /** Docked beside a tall display. */
  column: { w: 11, h: 60 },
  /** Docked beside a short display, or a phone's lower half. */
  "two-column": { w: 22, h: 31 },
  /** A wide, short box. */
  console: { w: 31, h: 21 },
} as const satisfies Record<string, { w: number; h: number }>;

export type Arrangement = keyof typeof ARRANGEMENTS;

export function classifyRegime(width: number, height: number): Regime {
  if (width >= 1220 && height >= 600) return "desktop";
  if (width >= 601 && width < 1220 && height >= 501) return "tablet";
  if (width >= 520 && height <= 500) return "phone-land";
  return "phone-port";
}

/** Remote open on first load: desktop and phone portrait yes, tablet and phone landscape no. */
export const DEFAULT_OPEN: Readonly<Record<Regime, boolean>> = {
  desktop: true,
  tablet: false,
  "phone-land": false,
  "phone-port": true,
};

export interface RemoteLayout {
  /** The user's open/closed choice per regime; a regime they have not touched uses its default. */
  readonly open: Readonly<Partial<Record<Regime, boolean>>>;
  /** The user asked for the remote to float over the stage instead of docking. */
  readonly float: boolean;
}

export const INITIAL_LAYOUT: RemoteLayout = { open: {}, float: false };

export function isOpen(layout: RemoteLayout, regime: Regime): boolean {
  return layout.open[regime] ?? DEFAULT_OPEN[regime];
}

/** Docked remotes never cover the display. Phone portrait docks below; there is no room to float. */
export function placement(layout: RemoteLayout, regime: Regime): Placement {
  if (regime === "phone-port") return "bottom";
  return layout.float ? "float" : "right";
}

/**
 * How the remote is laid out. Docked right or floating, its width follows from the height:
 * one column while that leaves keys big enough (about 40 px for a finger, 28 px for a mouse),
 * else two columns. Docked below, it gets the box left under the stage and bar, measured,
 * and takes the arrangement with the largest unit in it.
 */
export function arrangement(
  place: Placement,
  host: Size,
  coarse: boolean,
  box: Size | null,
): Arrangement {
  if (place === "bottom") return box ? bestFit(box) : "two-column";
  return host.height >= (coarse ? 680 : 500) ? "column" : "two-column";
}

/** The arrangement with the largest unit in `box`; the earlier one on a tie. */
export function bestFit(box: Size): Arrangement {
  let best: Arrangement = "column";
  let bestU = 0;
  for (const [name, { w, h }] of Object.entries(ARRANGEMENTS)) {
    const u = Math.min(box.width / w, box.height / h);
    if (u > bestU) {
      best = name as Arrangement;
      bestU = u;
    }
  }
  return best;
}

export function setOpen(layout: RemoteLayout, regime: Regime, open: boolean): RemoteLayout {
  return { ...layout, open: { ...layout.open, [regime]: open } };
}

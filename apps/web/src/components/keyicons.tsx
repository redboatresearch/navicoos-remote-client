/** Symbols printed on the remote's keys, 24×24, drawn in currentColor. */

import type { JSX } from "preact";

const Svg = ({ children, fill }: { children: JSX.Element | JSX.Element[]; fill?: boolean }) => (
  <svg
    class="key-icon"
    viewBox="0 0 24 24"
    fill={fill ? "currentColor" : "none"}
    stroke={fill ? "none" : "currentColor"}
    stroke-width="2.2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);

export const PagesSym = () => (
  <Svg fill>
    {[5, 12, 19].flatMap((y) =>
      [5, 12, 19].map((x) => (
        <rect key={`${x}${y}`} x={x - 2.2} y={y - 2.2} width="4.4" height="4.4" rx="0.8" />
      )),
    )}
  </Svg>
);

export const MenuSym = () => (
  <Svg>
    <path d="M4 6.5h16M4 12h16M4 17.5h16" />
  </Svg>
);

/** A helm: rim, hub and spokes. */
export const WheelSym = () => (
  <Svg>
    <circle cx="12" cy="12" r="6.5" />
    <circle cx="12" cy="12" r="1.8" />
    <path d="M12 2.5v19M2.5 12h19M5.3 5.3l13.4 13.4M18.7 5.3L5.3 18.7" stroke-width="1.8" />
  </Svg>
);

export const EnterSym = () => (
  <Svg>
    <path d="M4.5 12.5l5 5 10-11" />
  </Svg>
);

export const CancelSym = () => (
  <Svg>
    <path d="M6 6l12 12M18 6L6 18" />
  </Svg>
);

export const MarkSym = () => (
  <Svg fill>
    <path d="M12 2.5a7 7 0 0 0-7 7c0 5 7 12 7 12s7-7 7-12a7 7 0 0 0-7-7zm0 9.8a2.8 2.8 0 1 1 0-5.6 2.8 2.8 0 0 1 0 5.6z" />
  </Svg>
);

export const WaypointSym = () => (
  <Svg>
    <path d="M6 21V3.5M6 4h11l-2.5 4 2.5 4H6" />
  </Svg>
);

export const PowerSym = () => (
  <Svg>
    <path d="M12 3v8.5" />
    <path d="M7 6.2a7.5 7.5 0 1 0 10 0" />
  </Svg>
);

export const ZoomInSym = () => (
  <Svg>
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="M15.5 15.5L21 21M7.5 10.5h6M10.5 7.5v6" />
  </Svg>
);

export const ZoomOutSym = () => (
  <Svg>
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="M15.5 15.5L21 21M7.5 10.5h6" />
  </Svg>
);

/** A filled triangle pointing up; CSS turns it for the other directions. */
export const ArrowSym = () => (
  <Svg fill>
    <path d="M12 6l7 11H5z" />
  </Svg>
);

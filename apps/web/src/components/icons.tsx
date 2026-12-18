/** Small line icons, 20×20, drawn in currentColor. */

import type { JSX } from "preact";

const Svg = ({ children }: { children: JSX.Element | JSX.Element[] }) => (
  <svg
    class="icon"
    viewBox="0 0 20 20"
    width="18"
    height="18"
    fill="none"
    stroke="currentColor"
    stroke-width="1.6"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);

export const LockIcon = () => (
  <Svg>
    <rect x="4.5" y="9" width="11" height="8" rx="1.5" />
    <path d="M7 9V6.5a3 3 0 0 1 6 0V9" />
  </Svg>
);

export const EyeIcon = () => (
  <Svg>
    <path d="M2 10s3-5.5 8-5.5S18 10 18 10s-3 5.5-8 5.5S2 10 2 10z" />
    <circle cx="10" cy="10" r="2.3" />
  </Svg>
);

export const PointerIcon = () => (
  <Svg>
    <path d="M5 3l10 6.5-4.3 1.2L13 16l-2 1-2.3-5.2L5 15z" />
  </Svg>
);

export const FillIcon = () => (
  <Svg>
    <rect x="2.5" y="5" width="15" height="10" rx="1.5" />
    <path d="M5.5 10h9M7.5 8l-2 2 2 2M12.5 8l2 2-2 2" />
  </Svg>
);

export const RemoteIcon = () => (
  <Svg>
    <rect x="6" y="2.5" width="8" height="15" rx="2" />
    <circle cx="10" cy="7" r="1.6" />
    <path d="M8.5 11.5h3M8.5 14h3" />
  </Svg>
);

export const DockIcon = () => (
  <Svg>
    <rect x="2.5" y="4" width="15" height="12" rx="1.5" />
    <path d="M12.5 4v12" />
  </Svg>
);

export const FloatIcon = () => (
  <Svg>
    <rect x="2.5" y="4" width="15" height="12" rx="1.5" />
    <rect x="10" y="6.5" width="5" height="6" rx="1" />
  </Svg>
);

export const CloseIcon = () => (
  <Svg>
    <path d="M5 5l10 10M15 5L5 15" />
  </Svg>
);

export const FullscreenIcon = () => (
  <Svg>
    <path d="M11.5 8.5l5-5M12.5 3.5h4v4M8.5 11.5l-5 5M3.5 12.5v4h4" />
  </Svg>
);

export const FullscreenExitIcon = () => (
  <Svg>
    <path d="M16.5 3.5l-5 5M11.5 4.5v4h4M3.5 16.5l5-5M4.5 11.5h4v4" />
  </Svg>
);

/**
 * Full screen for the whole page through the Fullscreen API. Where the browser has none
 * (iPhone Safari), `fullscreenSupported` is false and the button is not drawn.
 */

/** The parts of `document` used here, so tests can pass a stand-in. */
export interface FullscreenDoc {
  readonly fullscreenEnabled?: boolean | undefined;
  readonly fullscreenElement: Element | null;
  readonly documentElement: {
    requestFullscreen?: ((o?: FullscreenOptions) => Promise<void>) | undefined;
  };
  exitFullscreen(): Promise<void>;
}

export function fullscreenSupported(doc: FullscreenDoc): boolean {
  return (
    doc.fullscreenEnabled === true && typeof doc.documentElement.requestFullscreen === "function"
  );
}

/** Enter full screen, or leave it if the page is already full screen. A refusal is ignored. */
export async function toggleFullscreen(doc: FullscreenDoc): Promise<void> {
  try {
    if (doc.fullscreenElement) await doc.exitFullscreen();
    else await doc.documentElement.requestFullscreen?.({ navigationUI: "hide" });
  } catch {
    // Refused (no user gesture, or blocked by policy): the page simply stays as it is.
  }
}

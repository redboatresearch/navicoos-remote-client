import { expect, test } from "vitest";
import { type FullscreenDoc, fullscreenSupported, toggleFullscreen } from "./fullscreen.ts";

function fakeDoc(enabled: boolean | undefined, withRequest = true) {
  const calls: string[] = [];
  const doc = {
    fullscreenEnabled: enabled,
    fullscreenElement: null as Element | null,
    documentElement: withRequest
      ? {
          requestFullscreen: async (o?: FullscreenOptions) => {
            calls.push(`enter ${o?.navigationUI}`);
            doc.fullscreenElement = {} as Element;
          },
        }
      : {},
    exitFullscreen: async () => {
      calls.push("exit");
      doc.fullscreenElement = null;
    },
  } satisfies FullscreenDoc;
  return { doc, calls };
}

test("supported only with fullscreenEnabled and requestFullscreen", () => {
  expect(fullscreenSupported(fakeDoc(true).doc)).toBe(true);
  expect(fullscreenSupported(fakeDoc(false).doc)).toBe(false);
  // iPhone Safari: no fullscreenEnabled and no requestFullscreen on elements.
  expect(fullscreenSupported(fakeDoc(undefined, false).doc)).toBe(false);
});

test("toggle enters, then leaves, full screen", async () => {
  const { doc, calls } = fakeDoc(true);
  await toggleFullscreen(doc);
  await toggleFullscreen(doc);
  expect(calls).toEqual(["enter hide", "exit"]);
});

test("a refused request is swallowed", async () => {
  const { doc } = fakeDoc(true);
  doc.documentElement.requestFullscreen = async () => {
    throw new TypeError("Permissions check failed");
  };
  await expect(toggleFullscreen(doc)).resolves.toBeUndefined();
});

/**
 * The video and everything drawn over it. Mounts the decoder and StageInput on DOM refs;
 * they draw and transform directly, so this component re-renders only when the status,
 * a notice or the lock flash changes.
 */

import { effect } from "@preact/signals";
import { useEffect, useRef, useState } from "preact/hooks";
import { VideoSink } from "../lib/decoder.ts";
import { StageInput } from "../lib/stage.ts";
import {
  aspect,
  attachSink,
  client,
  control,
  filled,
  mode,
  notice,
  pad,
  pointer,
  session,
  status,
  video,
  videoError,
  zoom,
} from "../store.ts";
import { LockIcon } from "./icons.tsx";

/** The Stage's StageInput, for the bar's reset and fill buttons. */
export const stageInput: { current: StageInput | null } = { current: null };

export function Stage() {
  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const [flash, setFlash] = useState(0);

  useEffect(() => {
    const stage = stageRef.current;
    const frame = frameRef.current;
    const canvas = canvasRef.current;
    const cursor = cursorRef.current;
    if (!stage || !frame || !canvas || !cursor) return;

    const sink = new VideoSink(canvas, {
      size: (w, h) => {
        aspect.value = w / h;
      },
      frame: () => {
        if (!video.peek()) video.value = true;
      },
      failed: (message) => {
        videoError.value = message;
      },
    });
    attachSink(sink);

    const input = new StageInput(stage, frame, cursor, {
      view: (v, fill) => {
        zoom.value = v.scale;
        filled.value = fill;
      },
      pointer: (p) => {
        pointer.value = p;
      },
      touch: (x, y, e) => client.touch(x, y, e),
      canTouch: () => mode.peek() === "ctrl" && control("touch").kind === "ready",
      coded: () => {
        const s = session.peek();
        return s ? { width: s.mfd.codedWidth, height: s.mfd.codedHeight } : null;
      },
      locked: () => setFlash((n) => n + 1),
    });
    stageInput.current = input;
    const stopMode = effect(() => input.setMode(mode.value, pad.value));
    const stopAspect = effect(() => input.setAspect(aspect.value));

    return () => {
      stopMode();
      stopAspect();
      input.destroy();
      stageInput.current = null;
      attachSink(null);
      sink.close();
    };
  }, []);

  const s = status.value;
  const err = videoError.value;
  const n = notice.value;

  return (
    <div class="stage" ref={stageRef}>
      <div class="frame" ref={frameRef}>
        <canvas ref={canvasRef} class="video" />
        <div class="cursor" ref={cursorRef} hidden />
      </div>
      {!video.value && <div class="stage-empty">{err ?? s.detail ?? "Waiting for video…"}</div>}
      {video.value && s.detail && (
        <div class={`stage-chip tone-${s.tone}`} role="status">
          {s.detail}
        </div>
      )}
      {flash > 0 && (
        <div class="lock-flash" key={flash} aria-hidden="true">
          <LockIcon />
        </div>
      )}
      {n && (
        <div class="toast" role="alert" key={n.seq}>
          {n.text}
        </div>
      )}
    </div>
  );
}

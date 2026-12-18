/**
 * H.264 video from the relay, decoded with WebCodecs and drawn to a canvas.
 *
 * Fallbacks:
 * - Probe configs with `isConfigSupported`, from a hardware hint down to a bare config,
 *   because some browsers throw on hints they do not know.
 * - A decode error closes a VideoDecoder for good, and a hardware decoder can accept a
 *   config and then fail on the stream. On the first error, rebuild with
 *   `prefer-software` and wait for the next keyframe.
 * - After every (re)configure, drop frames until a keyframe.
 * - Shed delta frames when the decode queue backs up.
 *
 * The canvas takes the decoded frame's display size, so its aspect follows the stream
 * (a real display's pixels need not be square), never a hard-coded size.
 */

import type { ConfigMessage } from "@nos-mirror/protocol";

export interface DecoderEvents {
  /** The decoded frames' display size changed (also fires on the first frame). */
  size(width: number, height: number): void;
  frame(): void;
  /** No config this browser can decode, or software decoding failed too. */
  failed(message: string): void;
}

/** avcC box from one SPS and one PPS, with 4-byte NAL lengths. */
export function buildAvcc(sps: Uint8Array, pps: Uint8Array): Uint8Array {
  const out = new Uint8Array(11 + sps.length + pps.length);
  out[0] = 1; // configurationVersion
  out[1] = sps[1] ?? 0; // AVCProfileIndication
  out[2] = sps[2] ?? 0; // profile_compatibility
  out[3] = sps[3] ?? 0; // AVCLevelIndication
  out[4] = 0xff; // lengthSizeMinusOne = 3
  out[5] = 0xe1; // one SPS
  out[6] = (sps.length >> 8) & 0xff;
  out[7] = sps.length & 0xff;
  out.set(sps, 8);
  const p = 8 + sps.length;
  out[p] = 1; // one PPS
  out[p + 1] = (pps.length >> 8) & 0xff;
  out[p + 2] = pps.length & 0xff;
  out.set(pps, p + 3);
  return out;
}

/** Split a relay video frame: flags byte (bit 0 keyframe), u64 BE timestamp in µs, then AVCC. */
export function parseFrame(buf: ArrayBuffer): {
  key: boolean;
  timestamp: number;
  data: Uint8Array;
} {
  const view = new DataView(buf);
  return {
    key: (view.getUint8(0) & 1) === 1,
    timestamp: Number(view.getBigUint64(1, false)),
    data: new Uint8Array(buf, 9),
  };
}

const log = (...a: unknown[]) => console.log("[decoder]", ...a);

export class VideoSink {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly events: DecoderEvents;
  private decoder: VideoDecoder | null = null;
  private codec = "";
  private description: Uint8Array | null = null;
  private forceSoftware = false;
  private waitingForKey = true;
  private generation = 0;

  constructor(canvas: HTMLCanvasElement, events: DecoderEvents) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.events = events;
  }

  configure(cfg: ConfigMessage): void {
    this.codec = cfg.codec;
    this.description = buildAvcc(Uint8Array.from(cfg.sps), Uint8Array.from(cfg.pps));
    this.forceSoftware = false;
    void this.start();
  }

  push(buf: ArrayBuffer): void {
    const d = this.decoder;
    if (d?.state !== "configured" || buf.byteLength < 10) return;
    const { key, timestamp, data } = parseFrame(buf);
    if (this.waitingForKey) {
      if (!key) return;
      this.waitingForKey = false;
    }
    if (d.decodeQueueSize > 5 && !key) return;
    try {
      d.decode(new EncodedVideoChunk({ type: key ? "key" : "delta", timestamp, data }));
    } catch (e) {
      // Throws if the decoder just closed on an error; the error callback rebuilds it.
      console.warn("[decoder] decode() threw:", (e as Error).message);
    }
  }

  close(): void {
    this.generation++;
    if (this.decoder && this.decoder.state !== "closed") this.decoder.close();
    this.decoder = null;
  }

  private async pickConfig(): Promise<VideoDecoderConfig | null> {
    if (!this.description) return null;
    const base: VideoDecoderConfig = { codec: this.codec, description: this.description };
    const hint: HardwareAcceleration = this.forceSoftware ? "prefer-software" : "prefer-hardware";
    const candidates: VideoDecoderConfig[] = [
      { ...base, hardwareAcceleration: hint, optimizeForLatency: true },
      { ...base, optimizeForLatency: true },
      base,
    ];
    for (const config of candidates) {
      try {
        if ((await VideoDecoder.isConfigSupported(config)).supported) return config;
      } catch (e) {
        console.warn("[decoder] isConfigSupported rejected a candidate:", (e as Error).message);
      }
    }
    return null;
  }

  private async start(): Promise<void> {
    this.close();
    const gen = this.generation;
    if (typeof VideoDecoder === "undefined") {
      // Browsers hide WebCodecs from plain-HTTP pages other than localhost.
      this.events.failed(
        globalThis.isSecureContext === false
          ? "Video needs a secure page: open this over HTTPS, or on localhost."
          : "This browser has no WebCodecs video decoder.",
      );
      return;
    }
    const config = await this.pickConfig();
    if (gen !== this.generation) return; // superseded by a newer config or close()
    if (!config) {
      this.events.failed(`This browser cannot decode ${this.codec}.`);
      return;
    }
    const decoder = new VideoDecoder({
      output: (frame) => this.draw(frame),
      error: (e) => this.onError(e, gen),
    });
    decoder.configure(config);
    this.decoder = decoder;
    this.waitingForKey = true;
    log(`configured ${this.codec}, hint ${config.hardwareAcceleration ?? "none"}`);
  }

  private draw(frame: VideoFrame): void {
    const { displayWidth: w, displayHeight: h } = frame;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.events.size(w, h);
    }
    this.ctx?.drawImage(frame, 0, 0, w, h);
    frame.close();
    this.events.frame();
  }

  private onError(e: DOMException, gen: number): void {
    if (gen !== this.generation) return;
    console.error("[decoder] decode error:", e.name, e.message);
    if (this.forceSoftware) {
      this.events.failed("Video decoding failed.");
      return;
    }
    this.forceSoftware = true;
    console.warn("[decoder] rebuilding in software, resync on next keyframe");
    void this.start();
  }
}

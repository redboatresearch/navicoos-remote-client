// Access unit in, browser frame out: the binary frame layout in packages/protocol,
// the RTP-timestamp clock it carries, and when a frame is not worth sending.

// Only VCL slices (1, 5) go out; SPS/PPS go in the config message. Chromium's decoder
// rejects filler (12) and the display's SEI (6) in AVCC samples; AUD (9) is redundant.
const FILTER_NAL_TYPES = new Set([6, 7, 8, 9, 12]);

const HEADER_BYTES = 9;

const kept = (nal: Uint8Array) => !FILTER_NAL_TYPES.has(nal[0] & 0x1f);

/** The binary frame for one access unit (layout in packages/protocol), or null when no NAL is left. */
export function encodeFrame(
  nals: Uint8Array[],
  isKeyframe: boolean,
  micros: number,
): Uint8Array | null {
  let size = HEADER_BYTES;
  for (const nal of nals) if (kept(nal)) size += 4 + nal.length;
  if (size === HEADER_BYTES) return null;

  const out = new Uint8Array(size);
  const dv = new DataView(out.buffer);
  out[0] = isKeyframe ? 1 : 0;
  dv.setBigUint64(1, BigInt(micros), false);
  let offset = HEADER_BYTES;
  for (const nal of nals) {
    if (!kept(nal)) continue;
    dv.setUint32(offset, nal.length, false);
    out.set(nal, offset + 4);
    offset += 4 + nal.length;
  }
  return out;
}

/** Convert RTP timestamps to microseconds, anchored to the first timestamp seen. */
export function makeToMicros(): (rtpTs: number, clockRate: number) => number {
  let firstTs: number | null = null;
  return (rtpTs: number, clockRate: number): number => {
    if (firstTs === null) firstTs = rtpTs;
    const delta = (rtpTs - firstTs) >>> 0; // unsigned 32-bit wrap
    return Math.round((delta * 1_000_000) / clockRate);
  };
}

/** About 2.5 s of video at the 3.3 Mbit/s a display sends: past that the client is not keeping up. */
export const MAX_BUFFERED_BYTES = 1024 * 1024;

/**
 * Drops frames for a client that is not keeping up, judged by its socket's unsent bytes.
 * Once dropping, it keeps dropping until a keyframe arrives with the buffer back under
 * the limit, since a decoder cannot resume on a delta frame.
 */
export class FrameGate {
  private readonly log: (msg: string) => void;
  private readonly limit: number;
  private dropped = 0;
  private dropping = false;

  constructor(log: (msg: string) => void, limit = MAX_BUFFERED_BYTES) {
    this.log = log;
    this.limit = limit;
  }

  /** Whether to send this frame now. Logs once when dropping starts and once when it ends. */
  admit(bufferedBytes: number, isKeyframe: boolean): boolean {
    const behind = bufferedBytes > this.limit;
    if (!this.dropping) {
      if (!behind) return true;
      this.dropping = true;
      this.dropped = 1;
      this.log(`client behind (${bufferedBytes} bytes unsent); dropping frames until a keyframe`);
      return false;
    }
    if (behind || !isKeyframe) {
      this.dropped++;
      return false;
    }
    this.dropping = false;
    this.log(`client caught up; resuming at a keyframe after dropping ${this.dropped} frames`);
    return true;
  }
}

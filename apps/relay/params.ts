// H.264 parameter sets for the browser's decoder config.
//
// The SDP's sprop-parameter-sets are only a first guess: a display may leave them out, and
// the parameter sets it sends in band with each keyframe are the ones its stream really uses.
// ParamSets starts from whatever the SDP gave and follows the in-band SPS and PPS, producing
// a new config message whenever they change (or first become complete).

import type { ConfigMessage } from "@nos-mirror/protocol";

const SPS = 7;
const PPS = 8;

/** WebCodecs codec string from an SPS: profile_idc, constraint flags and level_idc. */
export function codecFromSps(sps: Uint8Array): string {
  const hex = (b: number) => b.toString(16).padStart(2, "0");
  return `avc1.${hex(sps[1])}${hex(sps[2])}${hex(sps[3])}`;
}

function same(a: Uint8Array | null, b: Uint8Array): boolean {
  return a !== null && a.length === b.length && a.every((v, i) => v === b[i]);
}

export class ParamSets {
  private sps: Uint8Array | null;
  private pps: Uint8Array | null;
  private sentSps: Uint8Array | null = null;
  private sentPps: Uint8Array | null = null;

  /** From the SDP; either may be null when the SDP left it out. */
  constructor(sps: Uint8Array | null, pps: Uint8Array | null) {
    this.sps = sps && sps.length >= 4 ? sps : null;
    this.pps = pps && pps.length >= 1 ? pps : null;
  }

  /** Whether a config has been handed out; until then no frame can be decoded. */
  get ready(): boolean {
    return this.sentSps !== null;
  }

  /** Take any SPS and PPS among an access unit's NALs. */
  observe(nals: Uint8Array[]): void {
    for (const nal of nals) {
      const type = nal[0] & 0x1f;
      if (type === SPS && nal.length >= 4) this.sps = nal;
      else if (type === PPS && nal.length >= 1) this.pps = nal;
    }
  }

  /** The config to send now: when both sets are known and differ from what was last sent. */
  take(): ConfigMessage | null {
    const { sps, pps } = this;
    if (!sps || !pps) return null;
    if (same(this.sentSps, sps) && same(this.sentPps, pps)) return null;
    this.sentSps = sps.slice();
    this.sentPps = pps.slice();
    return { type: "config", codec: codecFromSps(sps), sps: Array.from(sps), pps: Array.from(pps) };
  }
}

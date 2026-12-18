// SDP (DESCRIBE body) -> StreamConfig.

import type { MediaDescription } from "sdp-transform";
import * as transform from "sdp-transform";
import type { StreamConfig } from "./types.ts";

/** StreamConfig from the first H.264 video section of an SDP body. */
export function parseSdp(sdpBody: string, baseUrl: string): StreamConfig {
  const { media } = transform.parse(sdpBody);

  const mediaSource = media.find(
    (m: MediaDescription) => m.type === "video" && m.rtp[0]?.codec === "H264",
  );

  if (!mediaSource) {
    throw new Error("No H264 video media section found in SDP");
  }

  // a=control may be relative to the base URL.
  let controlUrl = baseUrl;
  if (mediaSource.control) {
    if (mediaSource.control.toLowerCase().startsWith("rtsp://")) {
      controlUrl = mediaSource.control;
    } else {
      controlUrl = baseUrl.replace(/\/+$/, "") + "/" + mediaSource.control.replace(/^\/+/, "");
    }
  }

  const rtpEntry = mediaSource.rtp[0];
  const payloadType = rtpEntry?.payload ?? 96;
  const clockRate = rtpEntry?.rate ?? 90000;

  // Parameter sets from fmtp. A display may leave sprop-parameter-sets out, or
  // send something unusable; then sps/pps are null and the relay takes them from the
  // first keyframe instead.
  const fmtpConfig = mediaSource.fmtp[0]?.config ?? "";
  const params = transform.parseParams(fmtpConfig);
  const sprop = String(params["sprop-parameter-sets"] ?? "").split(",");
  const sps = decodeNal(sprop[0], 7);
  const pps = decodeNal(sprop[1], 8);

  return { controlUrl, sps, pps, payloadType, clockRate };
}

/** A base64 NAL of the given type, or null if missing, undecodable or of another type. */
function decodeNal(b64: string | undefined, type: number): Uint8Array | null {
  if (!b64?.trim()) return null;
  try {
    const nal = Uint8Array.from(atob(b64.trim()), (c) => c.charCodeAt(0));
    return nal.length > 0 && (nal[0] & 0x1f) === type ? nal : null;
  } catch {
    return null;
  }
}

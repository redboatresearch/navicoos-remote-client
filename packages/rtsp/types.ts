/**
 * SDP-derived stream configuration, produced once at handshake time.
 */
export interface StreamConfig {
  controlUrl: string; // resolved from SDP a=control:
  sps: Uint8Array | null; // raw NAL (starts 0x67), no start code / length prefix; null if the SDP had none
  pps: Uint8Array | null; // raw NAL (starts 0x68); null if the SDP had none
  payloadType: number;
  clockRate: number; // 90000 for H.264
}

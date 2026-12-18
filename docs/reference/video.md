# Video stream

## Endpoint

`rtsp://<mfd-ip>:554/screenmirror`. Several clients can connect at once and share one encoder. The stream needs no credentials and no prior 6633 session. Transport over TCP-interleaved RTP works.

Port 6633 has no message that controls video. Bitrate, frame rate and size are fixed on the display and cannot be changed by a client.

## Stream format by firmware generation

| Firmware | Format |
|---|---|
| NSS evo2 software 3.0 (2014) | H.264, scaled to 720x576, 15 fps |
| December 2014 Vulcan and NSO evo2, Vulcan 7 software 3.5 and 4.5 | H.264 at screen size, 15 fps, about 3.3 Mbit/s target |
| GO XSE NOS 18, Vulcan 9 NOS 20 and NOS 22 | H.264 at screen size, 15 fps, about 3.3 Mbit/s target |

All generations use RTP payload type 96.

## Measured stream (B&G display, NOS 22 era)

- H.264 Main profile, level 4.0 (`avc1.4d0028`), 90 kHz RTP clock, about 15 fps.
- Coded 1280x720 with sample aspect ratio 12:11, so display size 1396x720.
- IDR every 2 to 4 seconds. An SEI on every access unit; a large filler NAL on every IDR access unit.

A decoder needs to honour the SAR and tolerate the filler NALs.

## Touch coordinates against video size

TOUCH coordinates are screen pixels, as reported in PING_REPLY. On current firmware the video is encoded at screen size, so the coded video size equals the touch coordinate space. The 2014 NSS evo2 stream is scaled to 720x576, so there the video and touch spaces differ and a client must scale by the PING_REPLY resolution.

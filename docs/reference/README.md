# Navico MFD remote protocol reference

Reference for the two network services this client uses on a Navico NOS chartplotter (B&G Vulcan/Zeus, Simrad NSS/NSO, Lowrance HDS):

| Service | Port | Purpose |
|---|---|---|
| Remote control | TCP 6633 | Handshake, authorisation, touch and key input |
| Screen mirror | TCP 554 (RTSP) | H.264 stream of the screen at `rtsp://<ip>/screenmirror` |

The two services are independent. Nothing on port 6633 starts, stops, or configures the video stream.

## Pages

- [transport-and-session.md](transport-and-session.md): discovery, framing, connection lifecycle, authorisation, lock state and keepalive.
- [messages.md](messages.md): one entry per message type, with byte layouts and example hex.
- [key-codes.md](key-codes.md): button indices, Linux key codes, and which codes the display accepts and acts on.
- [video.md](video.md): RTSP endpoint and stream format by software version.
- [open-questions.md](open-questions.md): what needs a live display to settle.

Alternate control protocols the display accepts but this client does not use (NMEA 2000 PGN 65332, GoFree websocket, NMEA 0183 over TCP) are in [../protocols/](../protocols/README.md). Open work: [../plans/next-steps.md](../plans/next-steps.md).

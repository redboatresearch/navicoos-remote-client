# Navico MFD remote protocol reference

Reference for the two network services this client uses on a Navico NOS chartplotter (B&G Vulcan/Zeus, Simrad NSS/NSO, Lowrance HDS):

| Service | Port | Purpose |
|---|---|---|
| Remote control | TCP 6633 | Handshake, authorisation, touch and key input |
| Screen mirror | TCP 554 (RTSP) | H.264 stream of the screen at `rtsp://<ip>/screenmirror` |

The two services are independent. Nothing on port 6633 starts, stops, or configures the video stream.

## Pages

- [transport-and-session.md](transport-and-session.md): discovery, framing, connection lifecycle, authorisation, lock state, keepalive.
- [messages.md](messages.md): one entry per message type, with byte layouts and example hex.
- [key-codes.md](key-codes.md): button indices, Linux key codes, what the display accepts versus what this client sends.
- [video.md](video.md): RTSP endpoint, stream format per firmware generation.
- [version-differences.md](version-differences.md): 2014-era firmware against NOS 18, 20 and 22.
- [open-questions.md](open-questions.md): what needs a live display to settle.

Alternate control protocols the display accepts but this client does not use (NMEA 2000 PGN 65332, GoFree websocket, NMEA 0183 over TCP) are in [../protocols/](../protocols/README.md). Plans built on this reference: [../plans/next-steps.md](../plans/next-steps.md).

## What happens to a key press

1. The client sends a KEY message (opcode `0x1003`) carrying a Linux input key code and a press/release value on TCP 6633.
2. The display checks that the connection is authorised. If the display is unlocked it does not check the code against the button table it reported; if it is locked, only lock-bypass keys pass.
3. The display injects the key into its own input system through a per-connection virtual input device, alongside the built-in keypad. Each connected client gets its own device.
4. The display's keymap turns the Linux code into a function. Codes the keymap does not contain are dropped, as are codes outside the virtual device's fixed key list ([key-codes.md](key-codes.md)).
5. The display handles the key exactly as if the bezel button had been pressed. Hold time, and so long-press behaviour, depends only on the delay between the press and release messages.

Touch follows the same path through the same virtual device, as a single touch point.

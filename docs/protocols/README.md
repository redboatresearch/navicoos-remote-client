# Alternate control protocols

Protocols a Navico NOS display accepts besides the TCP 6633 control protocol and RTSP video that this client uses ([../reference/](../reference/README.md)). None is implemented in this client.

| Page | Transport | What it carries |
|---|---|---|
| [nmea2000-remote.md](nmea2000-remote.md) | NMEA 2000, PGN 65332 | Key press and release for every bezel and remote key (page keys, arrows, Enter, Exit, Menu, Power, MOB, Mark, Goto, digits, zoom, WIN, DISP, STBY/AUTO) and knob ticks. No touch. |
| [gofree-websocket.md](gofree-websocket.md) | Websocket, TCP 2053 | Named commands: MOB, waypoint at vessel, waypoints/routes/tracks, race timer, trip reset, alarm acknowledge and silence, settings writes (gated). No keys or touch. |
| [nmea0183-tcp.md](nmea0183-tcp.md) | NMEA 0183 over TCP 10110 | Inbound MOB, alarm ACK, alert commands, `$PNVC` parameter sets, navigation data. No keys or touch. |

## Other input routes

Less is known about these.

- **NMEA 2000 over Ethernet.** Displays can exchange NMEA 2000 traffic over the LAN: IEC 61162-450 lightweight Ethernet (UDP multicast), CAN over Ethernet over TCP through an IDS hub, and display-to-display forwarding. If any of these delivers a PGN 65332 frame to the display, the NMEA 2000 remote protocol would work over Wi-Fi without a CAN adapter. Whether remote-control PGNs are forwarded is not known.
- **Bluetooth LE remote (LR1).** Newer displays pair with the LR1 Bluetooth remote, and the user assigns its keys short-press and long-press actions. A BLE peripheral that copied the LR1's GATT service could send its few keys. The GATT service and characteristic UUIDs are not known.
- **Page-change requests between displays.** One display can ask another to change page. The transport is not known.

Not input routes: the display advertises over mDNS `_navico-mfd-rp._tcp` (6633), `_rtsp._tcp` (554), `_http._tcp` (80) and `_ftp._tcp` (21), with no NMEA service among them. SignalK is not supported.

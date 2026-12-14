# Alternate control protocols

Protocols a Navico NOS display accepts besides the TCP 6633 control protocol and RTSP video that this client uses ([../reference/](../reference/README.md)). None is implemented in this client. They are researched as possible alternate control transports.

| Page | Transport | What it carries | Tested on a unit |
|---|---|---|---|
| [nmea2000-remote.md](nmea2000-remote.md) | NMEA 2000, PGN 65332 | Key press and release for every bezel and remote key (page keys, arrows, Enter, Exit, Menu, Power, MOB, Mark, Goto, digits, zoom, WIN, DISP, STBY/AUTO) and knob ticks. No touch. | No |
| [gofree-websocket.md](gofree-websocket.md) | Websocket, TCP 2053 | Named commands: MOB, waypoint at vessel, waypoints/routes/tracks, race timer, trip reset, alarm acknowledge and silence, settings writes (gated). No keys or touch. | No |
| [nmea0183-tcp.md](nmea0183-tcp.md) | NMEA 0183 over TCP 10110 | Inbound MOB, alarm ACK, alert commands, `$PNVC` parameter sets, navigation data. No keys or touch. | No |

## Other input routes (leads)

Less is known about these. Each needs a listen-only test before anything is sent.

- **NMEA 2000 over Ethernet.** Displays can exchange NMEA 2000 traffic over the LAN in three ways: IEC 61162-450 lightweight Ethernet (UDP multicast), CAN over Ethernet over TCP (a display is normally the client of an IDS hub, which acts as server; clients find the server through a lookup on the hub's port 34569), and a display-to-display NMEA 2000 forwarder on multicast groups 239.238.55.72 and 239.238.55.73. If any of these delivers a PGN 65332 frame to the display, the NMEA 2000 remote protocol would work over Wi-Fi without a CAN adapter. Nothing shows yet that remote-control PGNs are forwarded. First test: listen on those groups with two displays and a real OP40 on the network.
- **Bluetooth LE remote (LR1).** Newer displays pair with the LR1 Bluetooth remote ("Press and hold the + and - keys together on the LR1 until it starts rapidly blinking red", then pair from the Bluetooth devices list). Its keys get short-press and long-press actions in a "Quick-Access Keys" dialog. A BLE peripheral that copied the LR1's GATT service could send its few keys. The GATT service and characteristic UUIDs are not known.
- **Page-change requests between displays.** One display can ask another to change page, as part of a display-to-display control feature with its own discovery. The transport is not known; shared settings between displays use multicast group 224.2.1.2, and this may use the same channel.

Not input routes: the display advertises over mDNS `_navico-mfd-rp._tcp` (6633), `_rtsp._tcp` (554), `_http._tcp` (80) and `_ftp._tcp` (21), with no NMEA service among them. SignalK is not supported.

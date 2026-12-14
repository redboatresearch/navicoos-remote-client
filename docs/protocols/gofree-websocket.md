# GoFree websocket (TCP 2053)

NOS displays run a websocket server for GoFree clients on TCP 2053. It accepts named commands such as MOB, waypoint at vessel and alarm acknowledge. It has no key, wheel, touch or page events.

**Status:** Not implemented in this client. Researched as a possible alternate control transport.

**Untested.** The command set below is known by name only. The JSON message format has not been captured, and nothing has been sent to a unit.

## What it carries

MOB; create waypoint at vessel position; create, update and delete waypoints, routes and tracks; race timer start, stop, reset, sync and set; trip log reset; notifications; alarm acknowledge, silence, activate and deactivate; settings writes (behind a gate); device lists and event subscriptions, which also make it a data source for reading the display's state. No keys, knob, touch or page selection. Details are in [Commands the display acts on](#commands-the-display-acts-on).

## Discovery

Displays announce their GoFree services on the GoFree multicast group 239.2.1.1, UDP port 2052, as described in the GoFree Tier 1 specification. The websocket server is announced under the service name `navico-nav-ws` with port 2053. The same announcements also list the TCP 6633 remote-control service (`navico-mfd-rp`).

Not every product enables the websocket. Products carry separate feature switches for the GoFree websocket and for GoFree remote control; which models enable each is not known. A display that does not announce `navico-nav-ws` should be assumed not to run it.

## Connection

`ws://<display-ip>:2053/`. The path, subprotocol and framing (text JSON frames are expected) are not yet confirmed.

No authentication or approval step is known. Unlike TCP 6633, no Allow prompt has been seen associated with this server. Each connection gets a numeric identifier on the display side; it is not a credential.

## Message types

Device and event-subscription messages (exact names):

| Name | Purpose |
|---|---|
| `DeviceListReq` | Request the list of devices |
| `DeviceList` | Reply carrying the device list |
| `DeviceReq` | Request one device's details |
| `EventReg` | Subscribe to an event |
| `EventUnreg` | Unsubscribe |
| `EventReq` | Read an event's current value |
| `EventSet` | Set or trigger an event; the route for commands |

## Commands the display acts on

Each is handled as an inbound event. JSON names and fields are not yet known; the labels below describe the function.

| Group | Commands |
|---|---|
| MOB | Mark man overboard and start MOB navigation |
| Waypoints, routes, tracks | Create waypoint at vessel position; create, update and delete waypoints, routes and tracks |
| Race timer | Start, stop, reset, sync to minute, set start value |
| Trip log | Reset trip |
| Notifications | Create a notification; chatter messages |
| Alarms | Acknowledge, silence, activate, deactivate (display labels "Acknowledge Alarm", "Silence Alarm", "Activate Alarm") |
| Settings | Write display settings, only when the settings gate is open (below) |

There is no command for keys, the rotary knob, or page selection.

## Settings gate

Settings writes from GoFree clients are accepted only while the display allows settings from GoFree. The display holds this as an on/off switch. Where it appears in the menus, and its default, are not yet known. The other commands are not behind this gate as far as is known.

## Safety

- MOB starts MOB navigation on the display and on networked displays. Send it only on a bench unit until the read side works.
- Alarm acknowledge and silence clear real alarms (depth, anchor, autopilot). A relay that offers them should require a deliberate action.

## Test sequence

1. Join 239.2.1.1:2052 and log the announcements. Confirm `navico-nav-ws` and port 2053.
2. Open `ws://<ip>:2053/` and send only read requests: `DeviceListReq`, then `EventReg` for a data item such as position. Record the replies to learn the JSON shape.
3. On a bench unit, send `EventSet` for MOB and confirm the MOB screen. Then try waypoint at vessel and alarm acknowledge.
4. Check whether any of these raise a prompt on the display.

## Open questions

- JSON names and fields for MOB, waypoint at vessel and alarm acknowledge. The GoFree Tier 2 specification is the first place to look.
- Which products enable the websocket and GoFree remote control.
- Whether any authentication exists that only shows up once connected.
- Where the "allow settings from GoFree" switch lives and its default.

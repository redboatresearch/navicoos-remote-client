# GoFree websocket (TCP 2053)

NOS displays run a websocket server for GoFree clients on TCP 2053. It accepts named commands such as MOB, waypoint at vessel and alarm acknowledge. It has no key, wheel, touch or page events.

**Status:** Not implemented in this client. The JSON message format is not known.

## What it carries

MOB; create waypoint at vessel position; create, update and delete waypoints, routes and tracks; race timer start, stop, reset, sync and set; trip log reset; notifications; alarm acknowledge, silence, activate and deactivate; settings writes (behind a gate); device lists and event subscriptions, which also make it a data source for reading the display's state. No keys, knob, touch or page selection. Details are in [Commands the display acts on](#commands-the-display-acts-on).

## Discovery

Displays announce their GoFree services on the GoFree multicast group 239.2.1.1, UDP port 2052, as described in the GoFree Tier 1 specification. The websocket server is announced under the service name `navico-nav-ws` with port 2053. The same announcements also list the TCP 6633 remote-control service (`navico-mfd-rp`).

Not every product enables the websocket. The websocket and GoFree remote control are enabled per product, separately; which models enable each is not known. A display that does not announce `navico-nav-ws` should be assumed not to run it.

## Connection

`ws://<display-ip>:2053/`. The path, subprotocol and framing (text JSON frames are expected) are not yet known.

No authentication or approval step is known.

## Message types

Device and event-subscription messages:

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

JSON names and fields are not yet known; the labels below describe the function.

| Group | Commands |
|---|---|
| MOB | Mark man overboard and start MOB navigation |
| Waypoints, routes, tracks | Create waypoint at vessel position; create, update and delete waypoints, routes and tracks |
| Race timer | Start, stop, reset, sync to minute, set start value |
| Trip log | Reset trip |
| Notifications | Create a notification; chatter messages |
| Alarms | Acknowledge, silence, activate, deactivate |
| Settings | Write display settings, only when the settings gate is open (below) |

There is no command for keys, the rotary knob, or page selection.

## Settings gate

Settings writes from GoFree clients are accepted only while the display allows settings from GoFree, an on/off setting. Where it appears in the menus, and its default, are not yet known. The other commands are not behind this gate as far as is known.

## Safety

- MOB starts MOB navigation on the display and on networked displays.
- Alarm acknowledge and silence clear real alarms (depth, anchor, autopilot). A relay that offers them should require a deliberate action.

## Open questions

- JSON names and fields for MOB, waypoint at vessel and alarm acknowledge. The GoFree Tier 2 specification is the first place to look.
- Which products enable the websocket and GoFree remote control.
- Whether any authentication exists that only shows up once connected.
- Where the setting that allows GoFree settings writes lives, and its default.

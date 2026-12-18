# Next steps

Two pieces of work after the protocol reference. The first changes how the browser and the relay server talk. The second is research into alternate control protocols.

## 1. Our own control scheme between browser and server

Today the browser sends raw 6633 KEY messages (Linux key code plus press or release) through the relay, and the browser decides when the release goes out. That puts hold timing on the slowest link. A 3 s Power hold or a Pages long-press measured across a phone on marina Wi-Fi and a relay on the internet arrives with the jitter of that path.

The plan is to stop forwarding key codes and send actions instead.

The agreed wire types for this are in [`packages/protocol`](../../packages/protocol/src/index.ts); where they differ from the sketch below, the types win. They have `action`, `hold_start`, `hold_end` and touch, and their action IDs differ from the names listed here ([mapping](../reference/key-codes.md#action-ids)). `hold(action, ms)`, `repeat` and `chord` are not in the types: the server owns timing, so a timed hold is its own action ID (for example `power_off`) and the browser never sends a duration, a count or a key combination.

**Browser to server.** Messages name what the user means, not the code:

- `click(action)`: short press and release, e.g. `mob`, `page`, `zoom_in`, `wheel_key`.
- `hold(action, ms)`: press, hold for a set time, release, e.g. `power` for 3000 ms.
- `hold_start(action)` / `hold_end(action)`: an open-ended hold driven by the user's finger, with the server enforcing a maximum.
- `repeat(action, count, interval_ms)`: e.g. ten `zoom_in` steps.
- `chord([actions])`: keys held together, released in a defined order.
- Touch stays as it is (down, move, up), batched.

Actions are the button names from [key-codes.md](../reference/key-codes.md) (`page`, `menu`, `zoomin`, `zoomout`, `power`, `waypoint`, `enter`, `cancel`, `mob`, `goto`, `mark`, `user`), plus names for things a bezel or a remote has that 6633 does not reach: `left`, `right`, `up`, `down`, `knob_cw`, `knob_ccw`, `win`, `disp`, `page_1`..`page_6`, `stby_auto`. The server answers each action with "sent", "not available on this transport" or "not available on this unit", so the UI greys out what it cannot do.

MOB and WheelKey are the reason to model this properly. A remote MOB has to be impossible to send by a stray tap, and on units without a MOB key it may be a chord (HDS manuals describe MOB as Mark and Enter pressed together; to check on a unit). WheelKey (`user`, KEY_L) can be set up for different short-press and long-press functions. As raw key codes in the browser, those differences live in UI code and in network timing. As actions, they live in one table on the server.

**Server to plotter.** The server owns all timing: press-to-release delay, repeat interval, chord ordering, and the minimum gap between key events. It maps each action to a 6633 KEY sequence for now. The action table is independent of transport: if another transport is chosen later (part 2), the server maps actions to it without changing the browser. The assumption is that server to plotter is the short hop: on the boat's LAN, or at least closer to the plotter than the browser is. If the relay ends up far from the boat, the gain is smaller and this needs measuring.

**What we don't know yet, and must test on a bench unit:**

- Which keys a model acts on when its bezel lacks them. A Vulcan reports only Page and Power; does it act on Menu, Enter, MOB? (open-questions item 1)
- KEY_A (STBY/AUTO). Does it reach the autopilot code, and what happens with no pilot attached? Never test this with a live autopilot. It stays out of the UI until tested.
- Hold thresholds. How long the display needs for a long press on Power, Pages, WheelKey and MOB, and whether there is an upper limit or auto-repeat. MOB has a hold timer on NOS 22, so a MOB click probably does nothing.
- Whether the display sees two keys held at once as a chord or drops one.
- The shortest press-to-release gap the display registers, which sets the repeat floor.

The thresholds go into the server's action table as measured values with the firmware version they were measured on.

## 2. Alternate transports under research

Port 6633 cannot send arrows, knob ticks, WIN, DISP, the direct page keys or digits. The display accepts input through other protocols too. Each is documented as a protocol reference, with what it carries, its open questions and a first test:

- [NMEA 2000 remote control, PGN 65332](../protocols/nmea2000-remote.md): key press and release for every bezel and remote key, plus knob ticks; everything 6633 sends except touch, and more.
- [GoFree websocket, TCP 2053](../protocols/gofree-websocket.md): named commands such as MOB, waypoint at vessel, routes, race timer and alarm acknowledge; no keys or touch.
- [NMEA 0183 over TCP 10110](../protocols/nmea0183-tcp.md): inbound MOB, alarm acknowledge, alert commands and parameter sets; no keys or touch.
- Further leads (NMEA 2000 over Ethernet, the LR1 Bluetooth remote, page-change requests between displays): [../protocols/README.md](../protocols/README.md#other-input-routes-leads).

None is implemented, and none has been tested on a unit. Anything that writes to the NMEA 2000 bus can reach the autopilot, so bus work starts on a bench backbone.

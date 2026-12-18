# NMEA 2000 remote control (PGN 65332)

Simrad OP40/OP50 and B&G ZC1/ZC2 style remotes send their keys and knob to a Navico MFD as PGN 65332 on the NMEA 2000 bus. A device that claims an address on the bus and sends these frames can drive the same functions.

**Status:** Not implemented in this client.

## What it carries

Key press and release for: Pages, the direct page keys (Chart, Radar, Sonar, Nav, Instruments), cursor arrows, Enter, Exit, Menu, Power, MOB, Mark, Goto, digits 0-9, zoom in and out, WIN (toggle split-screen window), DISP, WheelKey and STBY/AUTO; plus signed knob (wheel) ticks. Hold length is set by the sender, so long presses work.

PGN 65332 alone carries a superset of the key set the TCP 6633 control protocol ([reference](../reference/README.md)) can send. TCP 6633 has no arrows, knob ticks, WIN, DISP, direct page keys or digits. The one thing PGN 65332 lacks is touch.

## Which displays accept it

Vulcan on NOS 20 and NOS 22, and Vulcan and NSO evo2 on December 2014 software, act on PGN 65332. NSS evo2 software 3.0 (June 2014) ignores it. Support is enabled per product, and a display without it ignores the PGN.

## Frame

Single frame, 8 data bytes. PGN 65332 (`0xFF34`) is PDU2, so the CAN identifier has no destination field and every frame is a broadcast; the target display is named inside the data (byte 2). Send at priority 3, as the display does when it sends this PGN. CAN ID: `0x0CFF34ss`, where `ss` is the sender's source address.

| Byte | Bits | Field | Values |
|---|---|---|---|
| 0-1 | | proprietary header | `0x41 0x9F` (manufacturer code 1857 Simrad, industry group 4 marine). Frames with any other header are dropped. |
| 2 | | target | Source address of the display to control. Must equal that display's own claimed address. 255 is never accepted. See [Targeting](#targeting). |
| 3 | 0-2 | event type | 4 = key, 5 = wheel. Any other value does nothing. |
| 3 | 3-7 | unused | Ignored by the display. Send 0. |
| 4-5 | | unused | Ignored by the display. Send 0. |
| 6 | 7 | key state | Key events: 1 = pressed, 0 = released. |
| 6 | 0-7 | wheel ticks | Wheel events: signed 8-bit tick count. 0 is ignored. |
| 7 | | key code | Key events: USB HID keyboard usage ID (table below). Codes not in the table are dropped. |
| 7 | 2 | wheel flag | Wheel events: must be 0, or the frame is ignored. |

What a real OP40 or ZC1 puts in byte 3 bits 3-7 and bytes 4-5 is not known. The display ignores them, so zeros work for the display.

## Key codes

Byte 7 is the USB HID keyboard usage ID (HID Usage Tables, page 0x07): 4 = `a` through 29 = `z`, 30-39 = `1`-`0`, 40 = Enter, 79-82 = arrows, 89-98 = keypad `1`-`0`. The letters match the display's own PC-keyboard shortcuts (`W` Chart, `E` Radar, `D` DISP, `Z` MOB, `A` STBY).

"During assignment" says whether the key still acts while a remote assignment is running (see [Assignment](#assignment)).

| Byte 7 | HID key | Function | During assignment |
|---|---|---|---|
| 4 | `a` | STBY/AUTO (autopilot). See [Safety](#safety). | blocked |
| 6 | `c` | Toggle split-screen window (WIN) | blocked |
| 7 | `d` | DISP. Not delivered as a key press; it starts and drives assignment. | passes |
| 8 | `e` | Radar page | blocked |
| 10 | `g` | Goto | blocked |
| 15 | `l` | WheelKey (user key). Acts only on displays that have a WheelKey. | blocked |
| 16 | `m` | Menu | passes |
| 19 | `p` | Pages | blocked |
| 20 | `q` | Power | passes |
| 21 | `r` | Sonar (Echo) page | blocked |
| 23 | `t` | Nav page | blocked |
| 26 | `w` | Chart page | blocked |
| 27 | `x` | Mark / waypoint | blocked |
| 28 | `y` | Instruments (Info) page | blocked |
| 29 | `z` | MOB | passes |
| 30-33 | `1`-`4` | Digits 1-4 | passes |
| 34-38 | `5`-`9` | Digits 5-9 | blocked |
| 39 | `0` | Digit 0 | blocked |
| 40 | Enter | Enter | passes |
| 41 | Escape | Exit / Back | passes |
| 79 | Right | Cursor right | passes |
| 80 | Left | Cursor left | passes |
| 81 | Down | Cursor down | passes |
| 82 | Up | Cursor up | passes |
| 86 | keypad `-` | Zoom out | blocked |
| 87 | keypad `+` | Zoom in | blocked |
| 88 | keypad Enter | Enter (likely the knob press) | passes |
| 89-92 | keypad `1`-`4` | Digits 1-4 | passes |
| 93-97 | keypad `5`-`9` | Digits 5-9 | blocked |
| 98 | keypad `0` | Digit 0. Accepted on NOS 22; NOS 20 ignores it. | blocked |

Ignored: 25 `v`, 42 Backspace, 43 Tab, 58-65 F1-F8, 68 F11, 69 F12.

Enter (40) and keypad Enter (88) reach the display as two different keys. Whether every screen treats them alike is not known.

### Controller models

Which keys each controller model has is not documented here, apart from number keys: OP40 and ZC1 have 1-4, OP50 and ZC2 have 1-6. DISP is the configure key on all four.

| Model | Manufacturer code | Product code |
|---|---|---|
| OP40 | 1857 Simrad | 20040 |
| OP50 | 1857 Simrad | 20067 |
| ZC1 | 381 B&G | 30009 |
| ZC2 | 381 B&G | 30032 |
| OP10 / OP12 / OP30 | 1857 Simrad | 20054 / 20069 / 20012 |
| QS80 | 1857 Simrad | 20043 |
| RC42 | 1857 Simrad | 20005 |

## Key and wheel behaviour

**Press.** The first pressed frame for a key produces a key press on the display and starts the display's own auto-repeat.

**Held.** A real controller repeats the pressed frame while the key is down. If the repeats stop, the display ends the hold after a short timeout, so a sender holding a key keeps resending the pressed frame.

**Release.** A released frame produces a key release and stops repeat and the timeout.

**Long press.** Long-press functions (Power off, Pages, WheelKey, MOB) depend on how long the key stays down, so the sender controls them by when it sends the release.

**Wheel.** Each wheel frame turns the knob by `ticks` detents. Byte 6 = `0x01` is one detent one way and `0xFF` one detent the other. Which direction is clockwise is not known.

## Targeting

In normal operation a frame acts only when byte 2 equals the address this display has claimed on the bus, and only once the display's own address claim has completed. Byte 2 = 255 never acts. A frame that is not targeted does nothing, with one exception: DISP is processed by every display, because it starts assignment.

**The sender does not have to be an assigned controller.** In normal operation, targeting depends only on byte 2, so the display acts on keys from any sender, including one whose NAME it has not seen. A display that expects another controller may show a notice saying so.

**Sender NAME.** Use manufacturer code 1857 and industry group 4. Any device class works for keys in normal operation, but do not claim a display-class NAME (device class 120, function 130) with manufacturer Simrad or B&G: the display treats that sender as another display joining a pairing, not as a remote.

## Assignment

With several displays on one bus, a controller is assigned to one of them:

1. Hold DISP on the controller. Every display enters a global assignment and shows its number.
2. Press the number key for the display to control, then press it again to confirm.
3. The result goes to the controller as PGN 130845 parameters naming the display it should target. The controller then puts that display's source address in byte 2.

During assignment, a display counts a frame as targeted when the display being assigned is itself (matched by NAME, ignoring instance fields), not by byte 2. Keys marked "blocked" in the key table do nothing, and keys marked "passes" act only when they come from the controller being configured.

**PGN 130845** is a multi-frame Simrad proprietary message (canboat lists it as a Simnet parameter message). It tells a controller which display it is driving and carries related flags. Its field layout is not yet known. A sender that only needs to control one display can skip assignment and write that display's address into byte 2.

## Safety

- Byte 7 = 4 is STBY/AUTO. On a boat with an autopilot it engages or disengages the pilot. Never send it on a boat with a connected pilot.
- MOB (29) marks a man-overboard position and starts MOB navigation.
- Anything on the NMEA 2000 bus can reach the autopilot and other equipment.
- Don't transmit while the display is booting or before its address claim has completed; frames sent then are not targeted and are dropped.

## Sending from the relay

A relay would reach the bus through a USB-CAN adapter on the backbone:

1. Read the display's source address `xx` from its address claim (PGN 60928, CAN ID `0x18EEFFxx`).
2. Claim a free source address `ss` with a NAME of manufacturer 1857, industry group 4 and a non-display device class.
3. Send key frames with CAN ID `0x0CFF34ss`. Pages, press then release:
   - press: `41 9F xx 04 00 00 80 13`
   - release: `41 9F xx 04 00 00 00 13`

   One wheel detent each way: `41 9F xx 05 00 00 01 00` and `41 9F xx 05 00 00 FF 00`.
4. To hold a key, resend the pressed frame until the release.

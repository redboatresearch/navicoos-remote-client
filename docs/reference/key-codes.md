# Key codes

Two numbering schemes meet in a remote key press:

1. **Button index** (1 to 12): Navico's button enum, used only in the PING_REPLY table and the lock-bypass list.
2. **Linux key code** (`KEY_*` from `linux/input-event-codes.h`): what the KEY message carries.

The display then maps the Linux code to a function through its keymap. A code reaches the display's software only if it is in the virtual input device's fixed key list and in the keymap.

The PING_REPLY table tells a client which buttons the product's bezel has. It does not limit what the display accepts.

## Button index enum

| Index | Name | Linux code | Function | Label in this client | Client sends it? |
|---|---|---|---|---|---|
| 1 | `page` | 25 `KEY_P` | Pages | Page | yes, when reported |
| 2 | `menu` | 50 `KEY_M` | Menu | Menu | yes, when reported |
| 3 | `zoomin` | 78 `KEY_KPPLUS` | Zoom in (`+`) | Zoom In | yes, when reported |
| 4 | `zoomout` | 74 `KEY_KPMINUS` | Zoom out (`-`) | Zoom Out | yes, when reported |
| 5 | `power` | 16 `KEY_Q` | Power | Power | yes, when reported |
| 6 | `waypoint` | 45 `KEY_X` | Mark / waypoint | (none before this branch) | no before this branch; yes on it |
| 7 | `enter` | 28 `KEY_ENTER` | Enter | Enter | yes, when reported |
| 8 | `cancel` | 1 `KEY_ESC` | Exit / Cancel | Cancel | yes, when reported |
| 9 | `mob` | 44 `KEY_Z` | MOB | MOB | yes, when reported |
| 10 | `goto` | 34 `KEY_G` | Goto | Goto | yes, when reported |
| 11 | `mark` | 45 `KEY_X` | Mark / waypoint | Mark | yes, when reported |
| 12 | `user` | 38 `KEY_L` | WheelKey (user key) | WheelKey | yes, when reported |

`waypoint` and `mark` share `KEY_X`; the enum separates them, but the display receives the same key.

### Action IDs

The browser does not send these key names or codes. It sends the action IDs defined in [`packages/protocol`](../../packages/protocol/src/index.ts), and the relay turns each into key presses with its own timing. A key with a different long-press function has two IDs.

| Key name | Action IDs |
|---|---|
| `page` | `page` |
| `menu` | `menu` |
| `zoomin` | `zoom_in` |
| `zoomout` | `zoom_out` |
| `power` | `system_controls` (short press), `power_off` (long press) |
| `waypoint` | `waypoint` |
| `enter` | `enter` |
| `cancel` | `cancel` |
| `mob` | `mob_trigger` |
| `goto` | `goto` (short press), `goto_direct` (long press) |
| `mark` | `mark` |
| `user` | `wheelkey` (short press), `wheelkey_alt` (long press) |

The remaining action IDs have no key on port 6633: `touch` is the TOUCH message, and `rotary_step`, `dpad_move`, `win_cycle`, `win_maximize` and `text_input` need another transport. STBY/AUTO has no action ID.

The reference client's 11-entry `BUTTON_MAP` is the NSS evo3 table without index 6. Index 6 appears only on Elite Ti and HDS Touch.

## Key tables per product family

What each family reports in PING_REPLY on NOS 18 to NOS 22.

| Family | Buttons (index:code) | Count |
|---|---|---|
| Elite Ti | `page:25 zoomin:78 zoomout:74 power:16 waypoint:45` | 5 |
| NSS evo2, NSO evo2, IDS hub | `page:25 menu:50 zoomin:78 zoomout:74 power:16 enter:28 cancel:1 goto:34 mark:45 mob:44` | 10 |
| NSS evo3 | as NSS evo2, plus `user:38` | 11 |
| HDS Gen3, HDS Carbon | as NSS evo2, without `goto` | 9 |
| HDS Live | `page:25 menu:50 zoomin:78 zoomout:74 power:16 enter:28 cancel:1 mark:45` | 8 |
| HDS Touch | `page:25 zoomin:78 zoomout:74 power:16 waypoint:45 mob:44` | 6 |
| GO XSE/XSR, Vulcan | `page:25 power:16` | 2 |
| NSO evo3 | `power:16 page:25 user:38` | 3 |
| One further family (model not identified) | none; remote control and touch disabled | 0 |

Every family that allows remote control sets the lock-bypass list to Pages only. Which table a Zeus 3S reports is not yet confirmed; see [open-questions.md](open-questions.md).

## Keys the display accepts over 6633

Each connection's virtual input device declares the same fixed list of 58 key codes on every firmware generation from 2014 to NOS 22. A KEY message with any other code is dropped.

| Group | Linux codes |
|---|---|
| Letters | `KEY_A` to `KEY_Z` (30, 48, 46, 32, 18, 33, 34, 35, 23, 36, 37, 38, 50, 49, 24, 25, 16, 19, 31, 20, 22, 47, 17, 45, 21, 44) |
| Digits | `KEY_0` to `KEY_9` (11, 2-10) |
| Editing | `KEY_SPACE` 57, `KEY_ENTER` 28, `KEY_TAB` 15, `KEY_BACKSPACE` 14, `KEY_ESC` 1 |
| Punctuation | `KEY_KPPLUS` 78, `KEY_KPMINUS` 74, `KEY_SLASH` 53, `KEY_COMMA` 51, `KEY_DOT` 52 |
| Function | `KEY_F1` to `KEY_F10` (59-68) |
| Modifiers | `KEY_LEFTSHIFT` 42, `KEY_LEFTALT` 56 |

Not in the list, so not sendable: the arrow keys (103, 105, 106, 108), `KEY_KPENTER` (96), `KEY_POWER`, and every media key. The device also never produces wheel events.

### Codes that do something

The NOS 20 and NOS 22 keymap has 18 entries. Of those, the ones in the 58-code list are the twelve button-table codes above plus two more:

| Linux code | Function | Status |
|---|---|---|
| 30 `KEY_A` | STBY/AUTO autopilot key. Displays with a physical STBY/AUTO key use this code. | No family lists it in its button table. Untested. See the safety note below. |
| 46 `KEY_C` | Toggle split-screen window, the same function as WIN on the NMEA 2000 remote. Only the HDS Gen3 / HDS Carbon keypad has a key that sends it. | Untested. |
| any button-table code on a family that does not report it | as in the enum table, e.g. Menu, Enter, Cancel, Mark, MOB, Goto or WheelKey on a Vulcan, which reports only Page and Power | The display injects it. Whether a product without that bezel key acts on it is untested. |
| 17 `KEY_W` | Unknown function | Mapped only on the December 2014 Vulcan software; not in the NOS 20/22 keymap. |

On this branch the browser client offers the full button-index set (indices 1 to 12) whether or not the display reports them, marked as unreported, and does not offer STBY/AUTO.

**Safety.** STBY/AUTO engages or disengages the autopilot on a boat with one connected. It stays out of the UI until tested on a bench unit without a pilot.

### Codes that cannot be produced

| Input | Why |
|---|---|
| Cursor arrows / D-pad | The arrow codes are in the keymap but not in the 58-code list. Touch drag is the substitute; the NMEA 2000 remote protocol carries arrows ([../protocols/nmea2000-remote.md](../protocols/nmea2000-remote.md)). |
| Rotary knob turns | The knob is a separate input device on the display; the 6633 virtual device is not connected to it and never produces wheel events. Zoom In/Zoom Out are the substitute. |
| Rotary press | Available: the physical press sends `KEY_ENTER` 28, the same code as button 7. |
| NSS evo3 / HDS Gen3 keypad Enter | The physical keypad Enter sends `KEY_KPENTER` 96, which maps to a different Enter key from the 28 the remote can send. Whether every screen treats them alike is untested. |
| Letters, digits, space, backspace, F-keys | In the 58-code list but not in the keymap, so dropped. Text entry needs the on-screen keyboard via touch. |
| `KEY_H`, `KEY_J`, `KEY_K` | Sent by the HDS Live 12/16 keypad but not in the keymap. |
| Brightness, night mode, standby | No dedicated key codes. Power (16) opens the System Controls dialog; the rest is touch. |
| Multi-finger gestures | One touch point only; see [messages.md](messages.md#0x1001-touch). |

## Other remote accessories

The OP40/ZC1, OP50/ZC2 and similar NMEA 2000 keypads do not use port 6633. They send PGN 65332 on the NMEA 2000 bus, which carries wheel ticks and the keys the 6633 path cannot (WIN, DISP, direct page keys, digits, arrows). See [../protocols/nmea2000-remote.md](../protocols/nmea2000-remote.md). This client does not use that route.

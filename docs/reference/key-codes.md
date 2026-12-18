# Key codes

Two numbering schemes meet in a remote key press:

1. **Button index** (1 to 12): Navico's button enum, used only in the PING_REPLY table and the lock-bypass list.
2. **Linux key code** (`KEY_*` from `linux/input-event-codes.h`): what the KEY message carries.

The display acts on a code only if it accepts that code from the remote and has a function for it.

The PING_REPLY table tells a client which buttons the product's bezel has. It does not limit what the display accepts.

## Button index enum

| Index | Name | Linux code | Function |
|---|---|---|---|
| 1 | `page` | 25 `KEY_P` | Pages |
| 2 | `menu` | 50 `KEY_M` | Menu |
| 3 | `zoomin` | 78 `KEY_KPPLUS` | Zoom in (`+`) |
| 4 | `zoomout` | 74 `KEY_KPMINUS` | Zoom out (`-`) |
| 5 | `power` | 16 `KEY_Q` | Power |
| 6 | `waypoint` | 45 `KEY_X` | Mark / waypoint |
| 7 | `enter` | 28 `KEY_ENTER` | Enter |
| 8 | `cancel` | 1 `KEY_ESC` | Exit / Cancel |
| 9 | `mob` | 44 `KEY_Z` | MOB |
| 10 | `goto` | 34 `KEY_G` | Goto |
| 11 | `mark` | 45 `KEY_X` | Mark / waypoint |
| 12 | `user` | 38 `KEY_L` | WheelKey (user key) |

`waypoint` and `mark` share `KEY_X`; the enum separates them, but the display receives the same key.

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

Products with remote control disabled report no buttons and set PING_REPLY flag bits 0 and 1. Every family that allows remote control sets the lock-bypass list to Pages only. For the Zeus 3S, see [open-questions.md](open-questions.md#keys) item 6.

## Keys the display accepts over 6633

The display accepts these codes in a KEY message and drops any other:

| Group | Linux codes |
|---|---|
| Letters | `KEY_A` to `KEY_Z` (30, 48, 46, 32, 18, 33, 34, 35, 23, 36, 37, 38, 50, 49, 24, 25, 16, 19, 31, 20, 22, 47, 17, 45, 21, 44) |
| Digits | `KEY_0` to `KEY_9` (11, 2-10) |
| Editing | `KEY_SPACE` 57, `KEY_ENTER` 28, `KEY_TAB` 15, `KEY_BACKSPACE` 14, `KEY_ESC` 1 |
| Punctuation | `KEY_KPPLUS` 78, `KEY_KPMINUS` 74, `KEY_SLASH` 53, `KEY_COMMA` 51, `KEY_DOT` 52 |
| Function | `KEY_F1` to `KEY_F10` (59-68) |
| Modifiers | `KEY_LEFTSHIFT` 42, `KEY_LEFTALT` 56 |

The arrow keys (103, 105, 106, 108), `KEY_KPENTER` (96), `KEY_POWER` and the media keys are dropped.

### Codes that do something

Of the accepted codes, the display acts on the button codes in the enum table and two more:

| Linux code | Function | Status |
|---|---|---|
| 30 `KEY_A` | STBY/AUTO autopilot key, the code a physical STBY/AUTO key sends. No family lists it in its button table. | Untested. See the safety note below. |
| 46 `KEY_C` | Toggle split-screen window, the same function as WIN on the NMEA 2000 remote. Only the HDS Gen3 / HDS Carbon keypad has a key that sends it. | Untested. |

A button code that a family does not report is still accepted, for example Menu, Enter or MOB on a Vulcan, which reports only Page and Power. Whether a product without that bezel key acts on it is [open-questions](open-questions.md#keys) item 1.

Older display software does nothing with WheelKey (`KEY_L` 38), even when it is sent.

**Safety.** STBY/AUTO engages or disengages the autopilot on a boat with one connected. It stays out of the UI.

### Codes that cannot be produced

| Input | Why |
|---|---|
| Cursor arrows / D-pad | The display drops the arrow codes from the remote. Touch drag is the substitute; the NMEA 2000 remote protocol carries arrows ([../protocols/nmea2000-remote.md](../protocols/nmea2000-remote.md)). |
| Rotary knob turns | 6633 has no message for knob turns. Zoom In/Zoom Out are the substitute. |
| Rotary press | Available: the physical press sends `KEY_ENTER` 28, the same code as button 7. |
| NSS evo3 / HDS Gen3 keypad Enter | The physical keypad Enter sends `KEY_KPENTER` 96, which the remote cannot send. See [open-questions](open-questions.md#keys) item 5. |
| Letters, digits, space, backspace, F-keys | Accepted, but the display has no function for them. Text entry needs the on-screen keyboard via touch. |
| Brightness, night mode, standby | No dedicated key codes. Power (16) opens the System Controls dialog; the rest is touch. |
| Multi-finger gestures | One touch point only; see [messages.md](messages.md#0x1001-touch). |

## Other remote accessories

The OP40/ZC1, OP50/ZC2 and similar NMEA 2000 keypads do not use port 6633. They send PGN 65332 on the NMEA 2000 bus, which carries wheel ticks and the keys the 6633 path cannot (WIN, DISP, direct page keys, digits, arrows). See [../protocols/nmea2000-remote.md](../protocols/nmea2000-remote.md). This client does not use that route.

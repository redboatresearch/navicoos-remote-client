# Message reference

Framing for every message: `uint16 length` (bytes after this field), `uint16 opcode`, body. All integers big-endian. Offsets below are from the start of the frame, so the opcode is at offset 2 and the body starts at offset 4. See [transport-and-session.md](transport-and-session.md) for the session rules.

The layouts are the same on every firmware generation from 2014 to NOS 22 (see [version-differences.md](version-differences.md)).

---

## 0x0001 PING

Client to MFD. Requests device information. Accepted in any connection state.

| Offset | Size | Type | Field | Notes |
|---|---|---|---|---|
| 0 | 2 | u16 | length | `0x0006` |
| 2 | 2 | u16 | opcode | `0x0001` |
| 4 | 4 | u32 | ping_id | Echoed in PING_REPLY. Any value. |

Body must be at least 4 bytes; shorter frames are dropped without a reply.

The value `0x4403D7C3` that this client sends is a ping id, not a magic number: the display accepts any value.

Example:

```
00 06 00 01 44 03 d7 c3
```

---

## 0x0002 PING_REPLY

MFD to client, in reply to PING.

| Offset | Size | Type | Field | Notes |
|---|---|---|---|---|
| 0 | 2 | u16 | length | `107 + 8n` |
| 2 | 2 | u16 | opcode | `0x0002` |
| 4 | 4 | u32 | ping_id | echoed from PING |
| 8 | 1 | u8 | reserved | always 0 |
| 9 | 32 | char[32] | model | NUL-padded; `Default Model` if the display has none set |
| 41 | 32 | char[32] | friendly_name | NUL-padded; the name set on the display |
| 73 | 16 | char[16] | firmware_version | NUL-padded; `0.0.0` if unknown |
| 89 | 4 | u32 | flags | bit 0: remote control disabled on this display; bit 1: touch disabled |
| 93 | 4 | u32 | button_count | n |
| 97 | 8n | entries | buttons | per entry: `u32 button_index`, `u32 linux_keycode` |
| 97+8n | 2 | u16 | x_pixels | screen width in pixels |
| 99+8n | 2 | u16 | y_pixels | screen height in pixels |
| 101+8n | 2 | u16 | x_mm | intended as physical width in mm; current firmware sends the pixel width |
| 103+8n | 2 | u16 | y_mm | intended as physical height in mm; current firmware sends the pixel height |
| 105+8n | 4 | | (unset) | `length` covers 4 more bytes than the display fills in; ignore their contents |

The button entries are the product family's key table, one per bezel button. Button indices are listed in [key-codes.md](key-codes.md).

**Correction to this client.** `core.py` and `control.ts` read the strings at frame offsets 8, 40 and 72 (one byte early) and treat 24 bytes as the version. Because offset 8 is always zero, the first string always decoded as empty. The button count and table offsets were right: the client reads the low byte of `button_count` at offset 96 and entries from offset 97. On this branch `control.ts` reads model, friendly name and version from offsets 9, 41 and 73, reads the flags word, and reads `button_count` as a u32.

Example layout for a two-button table (Page and Power, as a Vulcan reports), 1280x720 screen. String contents are illustrative:

```
00 7b                          length 123 = 107 + 8*2
00 02                          opcode
44 03 d7 c3                    ping_id echoed
00                             reserved
56 75 6c 63 61 6e 20 39 00 ..  model "Vulcan 9", 32 bytes
4d 79 42 6f 61 74 00 ..        friendly name, 32 bytes
32 32 2e 33 00 ..              firmware version, 16 bytes
00 00 00 00                    flags
00 00 00 02                    button_count
00 00 00 01 00 00 00 19        button 1 (page) -> KEY_P (25)
00 00 00 05 00 00 00 10        button 5 (power) -> KEY_Q (16)
05 00 02 d0 05 00 02 d0        1280, 720, 1280, 720
xx xx xx xx                    unset
```

---

## 0x0003 AUTHENTICATE

Client to MFD. Identifies the client and requests input rights.

| Offset | Size | Type | Field | Notes |
|---|---|---|---|---|
| 0 | 2 | u16 | length | `0x0028` (40) |
| 2 | 2 | u16 | opcode | `0x0003` |
| 4 | 6 | u8[6] | client_id | Stored and remembered as the client's identity. Shown as a MAC address. Not checked against the TCP peer. |
| 10 | 32 | char[32] | client_name | Shown to the user in the Allow prompt. Up to 32 bytes, NUL-padded. |

A body shorter than 38 bytes is rejected with no reply.

Example (`00:11:22:33:44:55`, name `iPad`):

```
00 28 00 03 00 11 22 33 44 55 69 50 61 64 00 00
00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
00 00 00 00 00 00 00 00 00 00
```

---

## 0x0004 AUTH_RESULT

MFD to client.

| Offset | Size | Type | Field | Notes |
|---|---|---|---|---|
| 0 | 2 | u16 | length | `0x0009` |
| 2 | 2 | u16 | opcode | `0x0004` |
| 4 | 6 | u8[6] | client_id | echoed from AUTHENTICATE |
| 10 | 1 | u8 | result | 1 = authorised, 0 = denied or remote control disabled |

Sent immediately when the client id is remembered or remote control is disabled, otherwise only after the user answers the prompt on the display. A client that sees result 0 can keep the socket open, but every TOUCH and KEY will be dropped.

Example (authorised):

```
00 09 00 04 00 11 22 33 44 55 01
```

---

## 0x0006 LOCK_STATUS

MFD to client. Reports the display lock and which buttons still work while locked.

| Offset | Size | Type | Field | Notes |
|---|---|---|---|---|
| 0 | 2 | u16 | length | `7 + 4m` |
| 2 | 2 | u16 | opcode | `0x0006` |
| 4 | 1 | u8 | locked | 0 or 1 |
| 5 | 4 | u32 | bypass_count | m |
| 9 | 4m | u32[m] | bypass_buttons | button indices that still work while locked |

Sent during AUTHENTICATE handling when the display is locked (before AUTH_RESULT), and to every connection whenever the lock state changes. The list holds button indices, not key codes; the display matches it against the index half of the key table.

Example (locked, Pages still works):

```
00 0b 00 06 01 00 00 00 01 00 00 00 01
```

---

## 0x1001 TOUCH

Client to MFD. One touch point.

| Offset | Size | Type | Field | Notes |
|---|---|---|---|---|
| 0 | 2 | u16 | length | `0x000c` |
| 2 | 2 | u16 | opcode | `0x1001` |
| 4 | 4 | u32 | timestamp | Not used by the display. Any value. |
| 8 | 2 | u16 | x | Screen pixels, 0 to `x_pixels - 1` |
| 10 | 2 | u16 | y | Screen pixels, 0 to `y_pixels - 1` |
| 12 | 1 | u8 | type | see below |
| 13 | 1 | u8 | count | Not used by the display. Multitouch is not supported. |

Requires an authorised connection, touch enabled (PING_REPLY flag bit 1 clear), the display unlocked, and a body of at least 10 bytes.

| type | Action |
|---|---|
| 0 | down: finger down at (x, y) |
| 1 | move: if no touch is down, the display generates a down first; then moves to (x, y) |
| 2 | up: lifts the finger if one is down |
| 3 | same as 2 |
| 4 and above | ignored |

Gestures that need two fingers (pinch zoom, two-finger rotate) cannot be produced: there is one touch point and no way to select a second.

Coordinates are screen pixels, not coded video pixels. Where the screen size differs from the stream's coded size, scale with the PING_REPLY `x_pixels`/`y_pixels` (see [video.md](video.md#touch-coordinates-against-video-size)).

Example (down at 640,360):

```
00 0c 10 01 00 00 03 e8 02 80 01 68 00 01
```

---

## 0x1003 KEY

Client to MFD. Press or release one key.

| Offset | Size | Type | Field | Notes |
|---|---|---|---|---|
| 0 | 2 | u16 | length | `0x000a` |
| 2 | 2 | u16 | opcode | `0x1003` |
| 4 | 4 | u32 | keycode | Linux input key code (`KEY_*`), not a button index |
| 8 | 4 | u32 | value | 1 = press, 0 = release |

Processing:

1. The connection must be authorised and the body at least 8 bytes.
2. If the display is locked, the keycode must appear in the reported key table and that entry's button index must be in the lock-bypass list; otherwise the key is dropped.
3. If the display is unlocked, there is **no check against the key table**. Any keycode goes through.
4. `value` must be 0 or 1. Other values (including 2, the Linux autorepeat value) are dropped.
5. The display injects the key press or release into its input system.

Codes outside the virtual input device's fixed 58-code list are dropped, whatever the key table says. The list is in [key-codes.md](key-codes.md#keys-the-display-accepts-over-6633).

Long press: the display sees a real key-down and key-up, so holding is done by delaying the release message. The display's own long-press timers (Pages, STBY/AUTO and others) then apply. This client sent press and release back to back, which can only produce short presses; on this branch the browser sends press on `pointerdown` and release on `pointerup`.

Example (Pages press, then release):

```
00 0a 10 03 00 00 00 19 00 00 00 01
00 0a 10 03 00 00 00 19 00 00 00 00
```

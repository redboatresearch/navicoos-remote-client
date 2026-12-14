# Version differences

Firmware generations covered: NSS evo2 software 3.0 (June 2014), NSO evo2 software 3.0 and the first Vulcan release (December 2014), Vulcan 7 software 3.5 and 4.5, GO XSE on NOS 18, and Vulcan 9 on NOS 20 (May 2020) and NOS 22 (July 2022). For the Vulcan 7 and GO XSE releases only the key tables and video settings are covered.

## The 6633 protocol

The wire protocol did not change between June 2014 and July 2022:

- Same opcodes, same message layouts, same PING_REPLY offsets.
- Same KEY behaviour: no key-table check when unlocked, value restricted to 0 or 1.
- Same fixed 58-code key list.
- The December 2014 Vulcan and NSO evo2 releases run the same remote-control service.

## The key tables

The tables changed far more than the protocol:

| Firmware | Notable content |
|---|---|
| NSS evo2, NSO evo2 3.0 (2014) | NSS evo2-style 10-key table (`page`, `menu`, `zoomin`, `zoomout`, `power`, `enter`, `cancel`, `goto`, `mark`, `mob`) |
| First Vulcan release (2014) | No table configured, so the reported table is empty |
| Vulcan 7 software 3.5 | Vulcan and GO report only `power:16`; NSS evo3 shares the NSS evo2 row |
| Vulcan 7 software 4.5 | Vulcan and GO gain `page:25`; NSS evo3 gains WheelKey (index 12, code 38) |
| NOS 18, NOS 20, NOS 22 | NSS evo3 reports `user:38`; tables for HDS Live, NSO evo3 and the IDS hub added. NOS 20 and NOS 22 tables are identical. See [key-codes.md](key-codes.md#key-tables-per-product-family). |

Because the display never filtered unlocked key presses by table, a 2014-era Vulcan that reports zero or one button still accepts every key in the 58-code list. Not yet confirmed on hardware.

## The keymap

Which Linux codes the display acts on:

| Firmware | Entries | Difference |
|---|---|---|
| NSO evo2 3.0 (2014) | 16 | no WheelKey (`KEY_L`), no `KEY_KPENTER`, no `KEY_W` |
| First Vulcan release (2014) | 18 | adds `KEY_W` (17, function unknown) and `KEY_KPENTER` (96) |
| NOS 20, NOS 22 | 18 | adds WheelKey (`KEY_L`, 38) and `KEY_KPENTER`; drops `KEY_W` |

WheelKey therefore does nothing on NSO evo2 3.0 even if sent.

## The video stream

See [video.md](video.md#stream-format-by-firmware-generation). The 2014 NSS evo2 stream is scaled to 720x576; later generations encode at screen size.

## NMEA 2000 remote support

PGN 65332 remote control ([../protocols/nmea2000-remote.md](../protocols/nmea2000-remote.md)) is handled by the December 2014 Vulcan and NSO evo2 releases and by NOS 20 and NOS 22, but not by NSS evo2 3.0 (June 2014). NOS 22 adds keypad `0` (HID 98).

## Zeus 3S

Zeus 3S keypads use the same Linux codes as Vulcan 9 for Pages (25), Mark (45), Plus (78), Minus (74), WheelKey (38), Power (16), Exit (1), STBY/AUTO (30) and rotary press (28), with an NSS evo3-style keypad layout. That its remote-control service and keymap match Vulcan 9 on NOS 22 is likely but not yet confirmed.

# Open questions

Each item names the test on a live display that would settle it.

## Keys

1. **Unreported keys.** Send Menu (`KEY_M` 50) or Enter (28) to a Vulcan, which reports only Page and Power. Does the menu open? This decides whether the full button set is usable on every family or only on families whose bezel has the key.
2. **STBY/AUTO (`KEY_A` 30).** On a bench unit with no autopilot attached, does a KEY press of 30 raise the autopilot STBY/AUTO popup or a "no autopilot" message? Do not test on a boat with a live autopilot.
3. **`KEY_C` (46).** Confirm it toggles the split-screen window, as WIN does on the NMEA 2000 remote.
4. **Long press over the network.** Hold Power for 3 s (press, wait, release) and confirm the power-off prompt; hold Pages and record what the long press does.
5. **Enter variants.** The NSS evo3 keypad sends `KEY_KPENTER`; the remote can only send `KEY_ENTER`. Check that Enter works in a menu on an NSS evo3 or Zeus 3.
6. **Zeus 3S key table.** Log the PING_REPLY from a Zeus 3S. The reference client's `BUTTON_MAP` matches the NSS evo3 table exactly, which suggests the test display reports that table.
7. **Letters and digits.** Send `KEY_1` or `KEY_D` and confirm nothing happens. If the display reacts, codes outside the keymap are not dropped after all.

## Session

8. **Lock path.** Lock the touchscreen on the display while connected, confirm a LOCK_STATUS (`0x0006`) arrives, that touches are ignored, and that Pages still works.
9. **Allow prompt.** Connect with a new client id and record what the display shows, how long AUTH_RESULT takes, and whether anything happens 2 s after AUTHENTICATE (the display runs a 2 s timer while the request is pending).
10. **Two clients.** Two simultaneous connections create two input devices. Does the display handle both, and does touch from one interfere with the other's held touch?
11. **Several frames per write.** Send two frames in one TCP write, and one frame split across two writes. Clients currently send one frame per write, which works either way.
12. **Held keys at disconnect.** Press a key, drop the connection without a release, and confirm the key is released.

## Other control routes

Keys the 6633 path cannot send (arrows, knob ticks, WIN, DISP, direct page keys, digits) are carried by the NMEA 2000 remote protocol. That and the other alternate protocols have their own open questions in [../protocols/](../protocols/README.md).

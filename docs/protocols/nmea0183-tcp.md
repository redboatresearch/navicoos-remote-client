# NMEA 0183 over TCP (port 10110)

NOS displays serve NMEA 0183 sentences on TCP port 10110. On NOS 20 and NOS 22, lines sent back to the display on the same connection are parsed as NMEA 0183 input, and a few sentence types make the display act: MOB, alarm acknowledge and alert commands.

**Status:** Not implemented in this client. Researched as a possible alternate control transport.

**Untested.** Nothing has been sent to a unit. Receive is a per-product switch, so a given display may ignore input.

## What it carries

Inbound: MOB, alarm acknowledge, alert commands (acknowledge, silence), Navico proprietary parameter sets (`$PNVC`), and navigation data such as position, heading and depth. Outbound: the display's NMEA 0183 output. No keys, knob, touch or page selection.

## Connection

- TCP 10110 on the display's IP address. Plain text, one sentence per line, ending CR LF.
- The display sends its NMEA 0183 output to every connected client.
- Lines a client sends are read per line, trimmed of whitespace, and passed to the display's NMEA 0183 sentence parser. The display lists this source as "NMEA0183 over TCPIP" among its data sources.
- No login or approval step.

The GoFree Tier 1 specification states that data sent back to the display is ignored. NOS 20 and NOS 22 do pass inbound lines to the parser, but products carry one switch for NMEA 0183 over TCP and a separate one for receive over TCP, so on products with receive switched off the specification's statement is likely to hold. Which models enable receive is not known.

## Sentences that act

| Sentence | Effect |
|---|---|
| `--MOB` (IEC 61162-1 man overboard notification) | Marks MOB on the display |
| `--ACK` | Acknowledges an alarm by number |
| `--ACN` | Alert command: acknowledge, silence and related actions |
| `$PNVC` | Navico proprietary parameter set; field layout not known |

Other inbound sentences are treated as navigation data (position, heading, depth and so on) and can override or add to the display's data sources. The display also handles some factory test-mode sentences whose identifiers are not known; that is one more reason to keep test traffic to the sentences above.

There is no sentence for keys, the knob, or page selection.

## Serial NMEA 0183

The same parser serves the display's serial NMEA 0183 port where one exists: NSS evo2, NSS evo3, HDS Gen3, HDS Carbon, HDS Live and Elite Ti have one. GO and Vulcan have no NMEA 0183 serial port. The serial baud rate comes from the display's serial settings; the default is not confirmed (4800 or 38400 are the usual values).

## Safety

- A MOB sentence starts MOB navigation.
- Position, heading or depth sentences sent by mistake become data the display may show and navigate by. Send only the sentences under test, and on a bench unit.

## Test sequence

1. `nc <ip> 10110` and log what the display sends.
2. On a bench unit, send one `$PNVC` or `--MOB` sentence on the same connection and check whether "NMEA0183 over TCPIP" appears as a data source.
3. Send an `--ACK` for an active test alarm and confirm it clears.

## Open questions

- Which products enable receive over TCP.
- The `$PNVC` field layout and the parameters it can set.
- The talker IDs and field values the display accepts for `MOB`, `ACK` and `ACN`.

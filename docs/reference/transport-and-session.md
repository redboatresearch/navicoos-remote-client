# Transport and session

## Discovery

The display advertises the service over mDNS as `_navico-mfd-rp._tcp` on its control port, with TXT records `Model=<model>` and `Friendly=<friendly name>`. A client can find displays this way instead of using a fixed IP. The service is also listed in the display's GoFree multicast announcements (239.2.1.1, UDP 2052) under the name `navico-mfd-rp`.

## Listener

- TCP port 6633 on units from 2014 to NOS 22.
- Each connection has its own session state. Two connected clients act as two separate input devices.

## Framing

Every message in both directions is:

```
offset  size  field
0       2     length   uint16 big-endian, number of bytes that follow (opcode + body)
2       2     opcode   uint16 big-endian
4       n     body     length - 2 bytes
```

Frames with `length` of 0 or 1 are rejected. All multi-byte integers are big-endian. There are no sequence numbers, checksums, or per-message acknowledgements.

## Opcodes

| Opcode | Direction | Name |
|---|---|---|
| `0x0001` | client to MFD | PING |
| `0x0002` | MFD to client | PING_REPLY |
| `0x0003` | client to MFD | AUTHENTICATE |
| `0x0004` | MFD to client | AUTH_RESULT |
| `0x0006` | MFD to client | LOCK_STATUS |
| `0x1001` | client to MFD | TOUCH |
| `0x1003` | client to MFD | KEY |

The display ignores `0x0002`, `0x0004` and `0x0006` if a client sends them, and ignores any unknown opcode. The connection stays open in both cases. There is no opcode `0x0005`.

## Connection state

| State | Meaning |
|---|---|
| connected | After accept, and while waiting for the user to answer an authorisation prompt |
| denied | The user denied the client, or remote control is disabled on this display |
| authorised | Touch and key input are accepted |
| disconnected | Socket closed |

TOUCH and KEY are acted on only when authorised; otherwise they are dropped silently. PING works in any state.

## Handshake

```
client                                    MFD
  | -- PING (0x0001, id) ------------------> |
  | <------------- PING_REPLY (0x0002) ----- |   model, friendly name, fw, key table, resolution
  | -- AUTHENTICATE (0x0003, id, name) ----> |
  | <------------- LOCK_STATUS (0x0006) ---- |   only if the display is currently locked
  | <------------- AUTH_RESULT (0x0004) ---- |   immediately if the id is remembered, else after the user answers
  | -- TOUCH / KEY ... --------------------> |
```

PING is not required before AUTHENTICATE. Clients send it first because the reply carries the key table and resolution.

### Authorisation decision

On AUTHENTICATE the display stores the 6-byte client id and the name, then:

1. If the display is locked, it sends LOCK_STATUS first.
2. If remote control is disabled on this display, it sends AUTH_RESULT with result 0 and refuses input for the whole connection. PING_REPLY flag bit 0 tells a client this in advance ([messages.md](messages.md#0x0002-ping_reply)). Some products ship with remote control disabled.
3. If the client id is in the display's remembered list, it sends AUTH_RESULT with result 1.
4. Otherwise it asks the user on the display to allow or deny the client, and sends no AUTH_RESULT yet.

When the user answers, the display sends AUTH_RESULT with the answer. If the user allows the client and chooses to remember it, the id is added to the remembered list; if the user denies it, the id is removed.

The client id is whatever 6 bytes the client sends, normally its MAC address. The display does not compare it with the TCP peer's hardware address, so a client that reuses a remembered id skips the prompt. Treat a remembered id as a credential.

## Lock state

The display's touch/key lock sets a locked flag. While locked:

- every TOUCH is dropped;
- a KEY passes only if its key code appears in the reported key table and that button's index is in the lock-bypass list. Every product that allows remote control sets the bypass list to Pages only.

A change of lock state is pushed as LOCK_STATUS to every open connection, authorised or not, so a client can receive `0x0006` at any time after connecting.

## Keepalive and timeouts

The display sends nothing unprompted except LOCK_STATUS and AUTH_RESULT, and has no idle timeout. A client can use PING as an application-level liveness check, since the reply echoes the client's 32-bit id.

When the socket closes or errors, the display drops the session. Whether keys held at that moment are released is [open-questions](open-questions.md#session) item 12.

## Notes for clients

- LOCK_STATUS can arrive before AUTH_RESULT. A client must not treat the first frame after AUTHENTICATE as the result.
- If the display has never seen the client id, AUTH_RESULT arrives only after someone taps Allow on the display. A client should wait without a short timeout.

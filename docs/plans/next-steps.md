# Next steps

## Long-press timing

The relay holds a long press for `LONG_PRESS_MS` (1500 ms, in [`apps/relay/session.ts`](../../apps/relay/session.ts)), well past any likely threshold. The browser has already waited out its own long press before it sends `goto_direct` or `wheelkey_alt`, so the relay's hold adds to the wait the user feels. Measure how long the display needs for a long press on Power, Pages, WheelKey and MOB, then lower `LONG_PRESS_MS` to just past it.

## A client that falls behind

When a browser's socket has more than 1 MiB of video unsent (about 2.5 s at the display's bitrate), the relay drops frames for that client and resumes at the next keyframe once it has caught up ([`apps/relay/frames.ts`](../../apps/relay/frames.ts)). Check that limit on a phone on a weak link: it should skip ahead before the delay grows, and not drop frames on ordinary jitter.

## In-band parameter sets

Whether every display sends SPS and PPS in band with each keyframe (`scripts/probe_stream.ts` reports it). One that sends them neither in the SDP nor in band gives no video.

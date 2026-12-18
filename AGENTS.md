# Working in this repository

## Layout

- `packages/protocol`: wire types for the browser-relay WebSocket. Types only.
- `apps/web`: the web UI (Vite + Preact). `src/lib/` is plain TypeScript with no Preact imports: the relay client, the WebCodecs decoder, stage input (zoom, pan, touch), layout regimes, the session-to-status mapping, remote key presses (tap, long press, repeat, guarded hold), hotkeys, rotary detents, full screen and the screen wake lock; each is unit-tested. `src/store.ts` holds app state as `@preact/signals` and the one relay client. `src/components/` draws everything around the video. Styles are plain CSS with one set of custom properties per theme.
- `apps/relay`: the relay server (`node:http`/`node:https` and `ws`), speaking `packages/protocol`. It serves the built `apps/web/dist` (`static.ts`) and the WebSocket at `/ws` on one port; with `RELAY_CERT` and `RELAY_KEY` set it uses HTTPS. `cli.ts` parses its arguments, `--host` and `--quiet`, and picks the startup lines. `session.ts` maps actions to 6633 keys and builds the `session` message; `keys.ts` owns key timing.
- `packages/rtsp`: the relay's RTSP client, H.264 depacketizer and control-port client.
- `scripts/`: `probe_stream.ts`, an RTSP stream probe, and `relay_check.ts`, which connects to a running relay, prints its `session` and sends an action. Run with `node scripts/<name>.ts`. The root `tsconfig.json` type-checks them.
- `reference-client/`: frozen Python client. Do not lint, test, build or change it.
- `docs/`: protocol reference, alternate protocols and open work.

`packages/*` and `apps/*` are one pnpm workspace. Packages are private and consumed as `.ts` source through `exports`. Node runs `.ts` files directly, so use erasable TypeScript syntax only and write relative imports with the `.ts` extension.

`packages/rtsp`, `apps/relay` and `scripts/` were ported from Deno with their quirks kept. Their tsconfigs turn off `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`, and `biome.jsonc` turns off some lint rules for `packages/rtsp` and `scripts/`. Re-enable them as that code is reworked.

## Tasks

`mise.toml` pins the tools and defines every task; README lists the tasks and run commands. Run `mise install` and `pnpm install` once, and `mise run check` before you hand work back. WebCodecs needs a secure context: plain HTTP gives video on `localhost` only.

## Rules

- This repository is public. It may state what the display does and how its protocols work, including behaviour that differs by software version. It must not say how or from what that was learned: no firmware contents, file or symbol names, internal table sizes, comparisons of internals between releases, or test methods and tooling; no screenshots of the plotter's screen; and no mention of any private repository.
- Every config file and every dependency needs a reason you can state. No scaffolding for things nobody asked for.
- Pin dependency versions exactly. Versions shared by more than one package go in the `catalog` in `pnpm-workspace.yaml`.
- Keep the package scope out of everything except `package.json` names and import specifiers, so it can be renamed by find-and-replace.
- Never commit a certificate key.
- Work on a branch. Do not force-push or delete a branch without asking.
- When you report, say which commands you ran and what you did not test.

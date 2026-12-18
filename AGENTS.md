# Working in this repository

## Layout

- `packages/protocol`: wire types for the browser-relay WebSocket. Types only.
- `apps/web`: the web UI (Vite + Preact).
- `apps/relay`: the relay server (`node:http` and `ws`) and the proof-of-concept page it serves from `frontend/`.
- `packages/rtsp`: the relay's RTSP client, H.264 depacketizer and control-port client.
- `scripts/`: RTSP probes, run with `node scripts/<name>.ts`. The root `tsconfig.json` type-checks them.
- `reference-client/`: frozen Python client. Do not lint, test, build or change it.
- `docs/`: protocol reference and plans.

`packages/*` and `apps/*` are one pnpm workspace. Packages are private and consumed as `.ts` source through `exports`. Node runs `.ts` files directly, so use erasable TypeScript syntax only and write relative imports with the `.ts` extension.

`packages/rtsp`, `apps/relay` and `scripts/` were ported from Deno with their quirks kept. Their tsconfigs turn off `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`, and `biome.jsonc` turns off some lint rules for `packages/rtsp` and `scripts/`. Re-enable them as that code is reworked. Biome skips `apps/relay/frontend/`.

## Tasks

`mise.toml` pins the tools and defines every task. Run `mise install` and `pnpm install` once.

| Command | What it does |
|---|---|
| `mise run lint` | Biome lint and format check |
| `mise run format` | Biome format and safe fixes; writes files |
| `mise run typecheck` | `tsc` in every package and for `scripts/` |
| `mise run test` | Vitest in every package |
| `mise run build` | Build the web app |
| `mise run check` | lint, typecheck, test and build; what CI runs |
| `mise run dev` | Relay and Vite dev server together |
| `mise run relay <ip> [client-mac] [rtsp-port] [listen-port]` | Relay only |

Run `mise run check` before you hand work back.

## Rules

- This repository is public. Nothing derived from vendor firmware goes in: no firmware contents, no screenshots of the plotter's UI, nothing about how firmware was obtained or analysed, and nothing about any private repository.
- Every config file and every dependency needs a reason you can state. No scaffolding for things nobody asked for.
- Pin dependency versions exactly. Versions shared by more than one package go in the `catalog` in `pnpm-workspace.yaml`.
- Keep the package scope out of everything except `package.json` names and import specifiers, so it can be renamed by find-and-replace.
- Work on a branch. Do not force-push or delete a branch without asking.
- When you report, say which commands you ran and what you did not test.

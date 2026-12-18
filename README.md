# navicoos-remote-client

A browser remote for B&G, Simrad and Lowrance (Navico) chartplotters. A relay
server opens the display's RTSP screen-mirror stream and its remote-control
port, and serves both to a browser over one WebSocket: H.264 video decoded
with WebCodecs, and touch and key input going back.

The web UI is being rewritten. `apps/web` is an empty shell for it, and
`packages/protocol` holds the message types the new UI and the relay will
share. The relay that runs today still serves its own proof-of-concept page.

## Layout

```
apps/relay/          relay server (Node) and its proof-of-concept page
apps/web/            new web UI: Vite + Preact shell
packages/protocol/   TypeScript types for the browser-relay WebSocket
packages/rtsp/       RTSP client, H.264 depacketizer and control-port client
scripts/             RTSP transport and stream probes
reference-client/    original Python macOS client; unmaintained reference
docs/                protocol reference and plans
plans/               notes from building the relay
Dockerfile, docker-compose.yml, docker/   relay behind a WireGuard tunnel
```

`packages/*` and `apps/*` form a pnpm workspace. Packages are private and
imported as TypeScript source; nothing is published. Node runs the `.ts` files
directly, with no build step.

## Prerequisites

[mise](https://mise.jdx.dev). It installs the pinned Node, pnpm and Python
from `mise.toml`:

```sh
mise install
pnpm install
```

## Tasks

| Command | What it does |
|---|---|
| `mise run lint` | Biome lint and format check |
| `mise run format` | Biome format and safe fixes; writes files |
| `mise run typecheck` | `tsc` in every workspace package and for `scripts/` |
| `mise run test` | Vitest in every workspace package |
| `mise run build` | Builds the web app to `apps/web/dist` |
| `mise run check` | All of the above except `format`; what CI runs |
| `mise run dev` | Relay (default arguments) and the Vite dev server together |
| `mise run relay <ip> [client-mac] [rtsp-port] [listen-port]` | Relay only |

## Running the relay

`mise run relay` runs `node apps/relay/main.ts <ip> [client-mac] [rtsp-port] [listen-port]`.

```sh
mise run relay 192.168.0.1                           # the rest default
mise run relay 127.0.0.1 00:11:22:33:44:55 8554 8081
```

The arguments default to `192.168.0.1`, `00:11:22:33:44:55`, `554` and `8080`.
The relay connects to the display when a browser opens the page. The first
connection from a new client MAC has to be accepted on the display's screen.

Open `http://localhost:<listen-port>`. `VideoDecoder` needs a secure context,
so use `localhost` or HTTPS, not a bare LAN address.

Probes for checking a display's RTSP behaviour:

```sh
node scripts/probe_transport.ts <ip> [rtsp-port] [path] [--udp]
node scripts/probe_stream.ts <ip> [rtsp-port] [path] [--secs=8]
```

`scripts/probe_transport_ffprobe.sh <ip> [path] [rtsp-port]` cross-checks the
transport with ffprobe.

## Docker (relay behind a WireGuard tunnel)

To reach a chartplotter on a remote LAN, the relay runs in a container based on
[`linuxserver/wireguard`](https://docs.linuxserver.io/images/docker-wireguard/).
The container brings up the WireGuard client and runs the relay beside it.

```sh
mkdir -p wireguard
cp wg0.conf.example wireguard/wg0.conf   # then fill in your peer's values
$EDITOR docker-compose.yml               # set MFD_IP, and CLIENT_ID if you want
docker compose up --build
open http://localhost:8080
```

`MFD_IP` is the chartplotter's address as seen through the tunnel.

Use a split tunnel: set the peer's `AllowedIPs` to the chartplotter's subnet
(for example `192.168.0.0/24`), not `0.0.0.0/0`. With a full tunnel the relay's
port is reachable only from the Docker host. `wireguard/` and `*.conf` are
git-ignored and kept out of the image; the config is mounted read-only at run
time.

## Documentation

- [docs/reference/](docs/reference/README.md): the remote-control protocol on
  port 6633 and the video stream.
- [docs/protocols/](docs/protocols/README.md): other input routes under
  research.
- [docs/plans/next-steps.md](docs/plans/next-steps.md): what comes next.
- [reference-client/](reference-client/README.md): the original Python client.

## License

This project is MIT licensed; see [LICENSE](LICENSE). packages/rtsp includes code ported from Yellowstone, also under MIT; see [packages/rtsp/LICENSE-yellowstone](packages/rtsp/LICENSE-yellowstone).

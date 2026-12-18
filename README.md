# navicoos-remote-client

A browser remote for B&G, Simrad and Lowrance (Navico) chartplotters. A relay
server opens the display's RTSP screen-mirror stream and its remote-control
port, and serves both to a browser over one WebSocket: H.264 video decoded
with WebCodecs, and touch and key input going back.

The web UI in `apps/web` (Vite + Preact) shows the video with local zoom and
pan, Lock/View/Ctrl, the connection state, a hardware-style remote, full screen
and a screen wake lock while video plays. The relay serves the built UI and its
WebSocket on one port. `packages/protocol` holds the message types the UI and
the relay share.

## Layout

```
apps/relay/          relay server (Node); serves the built web UI
apps/web/            web UI: Vite + Preact
packages/protocol/   TypeScript types for the browser-relay WebSocket
packages/rtsp/       RTSP client, H.264 depacketizer and control-port client
scripts/             an RTSP stream probe, and a relay check that sends one action
reference-client/    original Python macOS client; unmaintained reference
docs/                protocol reference and plans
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
| `mise run dev <ip> [client-mac] [rtsp-port] [relay-port]` | Relay and the Vite dev server together |
| `mise run relay [--host <addr>] [--quiet] <ip> [client-mac] [rtsp-port] [listen-port]` | Relay only |

## Running it

All commands run from the repository root. The relay's arguments are
`<display-ip> [client-mac] [rtsp-port] [listen-port]`; they default to
`192.168.0.1`, `00:11:22:33:44:55`, `554` and `8080`. The relay connects to
the display when a browser opens the page. The first connection from a new
client MAC has to be accepted on the display's screen.

Video is decoded with WebCodecs, which browsers only offer to a secure page:
`http://localhost` works, but a phone or tablet opening `http://<lan-address>`
gets no video. For those, serve HTTPS (below).

### Development

`mise run dev` starts the relay and the Vite dev server together. Vite serves
the UI on port 5173 with hot reload and forwards the page's WebSocket (`/ws`)
to the relay. Ctrl-C stops both.

```sh
# mise run dev <display-ip> <client-mac> <rtsp-port> <relay-port>
mise run dev 192.168.0.1 00:11:22:33:44:55 554 8081
```

Open `http://localhost:5173`. The relay port defaults to `8081` here so it does
not clash with a production relay on `8080`. Add `?theme=day` or
`?theme=red-night` for the other themes; night is the default.

### Production over HTTP (this computer only)

Build the UI once, then start the relay; it serves `apps/web/dist` and the
WebSocket at `/ws` on the same port.

```sh
mise run build
mise run relay 192.168.0.1 00:11:22:33:44:55 554 8080
```

Open `http://localhost:8080`. If the UI has not been built, the page says to
run `mise run build`. Rebuild after pulling changes; a running relay picks up
the new build on the next page load.

The relay listens on every interface and prints its LAN addresses at startup.
Two options, before or after the positional arguments, change that:

- `--host <addr>` (or `RELAY_HOST`) listens on one address only. With a
  loopback address such as `127.0.0.1` nothing else on the network can reach
  the relay, and it prints that URL instead of the LAN addresses.
- `--quiet` (or `RELAY_QUIET=1`) leaves the LAN addresses out.

```sh
mise run relay --host 127.0.0.1 192.168.0.1 00:11:22:33:44:55 554 8080
```

### Production over HTTPS (phones and tablets on the LAN)

Give the relay a certificate and key in `RELAY_CERT` and `RELAY_KEY` (PEM file
paths). With both set it serves the UI and the WebSocket over HTTPS and WSS;
with neither it serves plain HTTP. [mkcert](https://github.com/FiloSottile/mkcert)
makes a certificate that phones can trust. On the Mac:

```sh
brew install mkcert
mkcert -install                      # creates a local certificate authority
mkdir -p ~/.relay-cert && cd ~/.relay-cert
# Name every way the phone will reach the Mac: its .local name and its LAN IP.
mkcert -cert-file cert.pem -key-file key.pem mymac.local 192.168.1.20 localhost
```

Find the Mac's name with `scutil --get LocalHostName` (add `.local`) and its
IP with `ipconfig getifaddr en0`. Then, once per phone or tablet, install
mkcert's root certificate, `rootCA.pem` in the folder `mkcert -CAROOT` prints:

- iPhone and iPad: AirDrop or email `rootCA.pem` to the device, install the
  profile in Settings, then turn on full trust for it in Settings > General >
  About > Certificate Trust Settings.
- Android: Settings > Security > Encryption & credentials > Install a
  certificate > CA certificate, and pick `rootCA.pem`.

Keep `rootCA-key.pem` on the Mac; never copy or share it. Start the relay with
the certificate, from the repository root:

```sh
mise run build
RELAY_CERT=~/.relay-cert/cert.pem RELAY_KEY=~/.relay-cert/key.pem \
  mise run relay 192.168.0.1 00:11:22:33:44:55 554 8443
```

Open `https://mymac.local:8443` (or `https://192.168.1.20:8443`) on the phone.
The relay prints the addresses it listens on. If the Mac's IP changes, make a
new certificate that names it.

`mise run dev` uses the same certificate when the variables are set: Vite then
serves HTTPS too, so a phone can use the dev server at
`https://mymac.local:5173`.

```sh
RELAY_CERT=~/.relay-cert/cert.pem RELAY_KEY=~/.relay-cert/key.pem \
  mise run dev 192.168.0.1 00:11:22:33:44:55 554 8081
```

Full screen is offered where the browser supports it (not on iPhone; add the
page to the Home Screen there instead). While video plays, the page asks the
browser to keep the screen on; browsers that lack the Screen Wake Lock API
ignore it.

### Checking a relay without a browser

`scripts/relay_check.ts` connects to a running relay, prints its `session`
and sends an action:

```sh
node scripts/relay_check.ts ws://127.0.0.1:8081/ws --action=menu --then=cancel
# Against an HTTPS relay, trust its certificate authority:
NODE_EXTRA_CA_CERTS="$(mkcert -CAROOT)/rootCA.pem" \
  node scripts/relay_check.ts wss://localhost:8443/ws --action=menu --then=cancel
```

### RTSP stream probe

`scripts/probe_stream.ts` reads a display's stream for a few seconds and
reports what it carries:

```sh
node scripts/probe_stream.ts <ip> [rtsp-port] [path] [--secs=8]
```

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

The image builds the web UI and the relay serves it on port 8080.

`MFD_IP` is the chartplotter's address as seen through the tunnel; left empty, it is `192.168.0.1`.

Use a split tunnel: set the peer's `AllowedIPs` to the chartplotter's subnet
(for example `192.168.0.0/24`), not `0.0.0.0/0`. With a full tunnel the relay's
port is reachable only from the Docker host. `wireguard/` and `*.conf` are
git-ignored and kept out of the image; the config is mounted read-only at run
time.

## Documentation

- [docs/reference/](docs/reference/README.md): the remote-control protocol on
  port 6633 and the video stream.
- [docs/protocols/](docs/protocols/README.md): other input routes, not used
  by this client.
- [docs/plans/next-steps.md](docs/plans/next-steps.md): open work.
- [reference-client/](reference-client/README.md): the original Python client.

## License

This project is MIT licensed; see [LICENSE](LICENSE). packages/rtsp includes code ported from Yellowstone, also under MIT; see [packages/rtsp/LICENSE-yellowstone](packages/rtsp/LICENSE-yellowstone).

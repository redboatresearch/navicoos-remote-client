# nos-mirror: Node RTSP->WebSocket relay running behind a
# WireGuard tunnel so it can reach a B&G/Navico chartplotter on a remote LAN.
#
# Base image is linuxserver/wireguard (s6-overlay v3). We graft the Node
# binary in, copy the workspace with the relay's production dependencies, and
# register the relay as an s6 longrun service that starts alongside the
# WireGuard client.

# Pin the Node version. linuxserver/wireguard is Alpine (musl), so take the
# binary from the official Alpine (musl) Node image.
FROM node:26.15.0-alpine AS node

# Install only the relay and the packages it depends on, with the pinned pnpm.
FROM node AS deps
RUN npm install --global pnpm@12.29.0
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages ./packages
COPY apps ./apps
RUN pnpm install --frozen-lockfile --prod --filter "@nos-mirror/relay..."

FROM linuxserver/wireguard:latest

# --- Node runtime -----------------------------------------------------------
# The musl node binary also needs libstdc++ and libgcc_s, which the base image
# lacks. Copy the ones it was built against from the same image.
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/lib/libstdc++.so.6* /usr/lib/libgcc_s.so.1 /usr/lib/
RUN node --version

ENV MFD_IP=192.168.0.1

# --- Application ------------------------------------------------------------
# Node runs main.ts directly; main.ts reads ./frontend/* relative to itself,
# and pnpm's node_modules symlinks resolve @nos-mirror/rtsp to packages/rtsp.
WORKDIR /app
COPY --from=deps /app ./

# --- s6 service -------------------------------------------------------------
# docker/root/ mirrors the container filesystem: it drops the relay longrun
# service into /etc/s6-overlay/s6-rc.d and registers it in the user bundle.
COPY docker/root/ /
RUN chmod +x /etc/s6-overlay/s6-rc.d/relay/run

# Relay HTTP/WebSocket port.
EXPOSE 8080

# The relay in a linuxserver/wireguard (s6-overlay) image, to reach a display on a remote LAN.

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

# Build the web app; the relay serves apps/web/dist.
FROM node AS web
RUN npm install --global pnpm@12.29.0
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages ./packages
COPY apps ./apps
RUN pnpm install --frozen-lockfile --filter "@nos-mirror/web..." \
 && pnpm --filter "@nos-mirror/web" run build

FROM linuxserver/wireguard:latest

# The musl node binary also needs libstdc++ and libgcc_s, which the base image
# lacks. Copy the ones it was built against from the same image.
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/lib/libstdc++.so.6* /usr/lib/libgcc_s.so.1 /usr/lib/
RUN node --version

ENV MFD_IP=192.168.0.1

# Node runs main.ts directly; it serves ../web/dist relative to itself.
WORKDIR /app
COPY --from=deps /app ./
COPY --from=web /app/apps/web/dist ./apps/web/dist

# docker/root/ mirrors the container filesystem: it drops the relay longrun
# service into /etc/s6-overlay/s6-rc.d and registers it in the user bundle.
COPY docker/root/ /
RUN chmod +x /etc/s6-overlay/s6-rc.d/relay/run

EXPOSE 8080

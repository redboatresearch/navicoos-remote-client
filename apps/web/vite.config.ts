import { readFileSync } from "node:fs";
import preact from "@preact/preset-vite";
import { defineConfig } from "vite";

// In development the page comes from Vite and the WebSocket at /ws goes on to the relay.
// RELAY_PORT is the relay's listen port (`mise run dev` sets it). With RELAY_CERT and
// RELAY_KEY set, the relay serves HTTPS and so does this server, with the same certificate,
// so a phone on the LAN gets a secure context here too.
const { RELAY_CERT, RELAY_KEY, RELAY_PORT = "8081" } = process.env;
const https =
  RELAY_CERT && RELAY_KEY
    ? { cert: readFileSync(RELAY_CERT), key: readFileSync(RELAY_KEY) }
    : undefined;

export default defineConfig({
  plugins: [preact()],
  server: {
    host: true,
    https,
    proxy: {
      // The certificate names the LAN host, not 127.0.0.1, so this one hop skips the check.
      "/ws": {
        target: `${https ? "wss" : "ws"}://127.0.0.1:${RELAY_PORT}`,
        ws: true,
        secure: false,
      },
    },
  },
});

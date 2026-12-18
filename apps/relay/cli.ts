// Command line and environment for the relay:
//   node apps/relay/main.ts [--host <addr>] [--quiet] <display-ip> [client-mac] [rtsp-port] [listen-port]
// RELAY_HOST and RELAY_QUIET=1 stand in for the flags when those are not given.

import net from "node:net";
import { parseArgs } from "node:util";

export interface RelayOptions {
  /** The display's address. */
  ip: string;
  /** Client MAC for the 6633 AUTH handshake. */
  clientId: string;
  /** The display's RTSP port. A real display serves 554; a forwarded one may not. */
  rtspPort: number;
  /** Address the relay listens on. */
  host: string;
  /** Port the relay serves the app and its WebSocket on. */
  listenPort: number;
  /** Leave out the LAN addresses at startup. */
  quiet: boolean;
}

export const USAGE =
  "usage: node apps/relay/main.ts [--host <addr>] [--quiet] " +
  "<display-ip> [client-mac] [rtsp-port] [listen-port]";

function port(value: string, what: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 65535)
    throw new Error(`${what} must be a port number, not "${value}"`);
  return n;
}

/** Options from argv (without node and the script) and the environment. Throws on bad input. */
export function parseOptions(argv: string[], env: NodeJS.ProcessEnv): RelayOptions {
  const { values, positionals } = parseArgs({
    args: argv,
    options: { host: { type: "string" }, quiet: { type: "boolean" } },
    allowPositionals: true,
    strict: true,
  });
  if (positionals.length > 4)
    throw new Error(`too many arguments: ${positionals.slice(4).join(" ")}`);
  const [ip = "192.168.0.1", clientId = "00:11:22:33:44:55", rtsp = "554", listen = "8080"] =
    positionals;
  const host = values.host ?? (env.RELAY_HOST || "0.0.0.0");
  if (!host) throw new Error("--host needs an address");
  return {
    ip,
    clientId,
    rtspPort: port(rtsp, "rtsp-port"),
    host,
    listenPort: port(listen, "listen-port"),
    quiet: values.quiet ?? env.RELAY_QUIET === "1",
  };
}

/** Whether only this machine can reach an address. */
export function isLoopback(host: string): boolean {
  if (host === "localhost") return true;
  if (net.isIPv4(host)) return host.startsWith("127.");
  if (net.isIPv6(host)) {
    const h = host.toLowerCase();
    return h === "::1" || /^::ffff:127\./.test(h);
  }
  return false;
}

/** Whether an address means every interface. */
function isWildcard(host: string): boolean {
  return host === "0.0.0.0" || host === "::";
}

function url(scheme: string, host: string, port: number): string {
  return `${scheme}://${net.isIPv6(host) ? `[${host}]` : host}:${port}/`;
}

/**
 * The startup lines. On every interface: localhost, then each LAN address unless quiet.
 * On one address: that address only, since nothing else reaches it.
 */
export function startupLines(
  opts: Pick<RelayOptions, "ip" | "host" | "listenPort" | "quiet">,
  scheme: "http" | "https",
  lanAddresses: string[],
): string[] {
  const { ip, host, listenPort, quiet } = opts;
  if (!isWildcard(host)) {
    const lines = [`Relay for ${ip}, serving the app on ${url(scheme, host, listenPort)}`];
    if (scheme === "http" && !isLoopback(host)) {
      lines.push("  (plain HTTP: video plays on localhost only; see README for HTTPS)");
    }
    return lines;
  }
  const lines = [`Relay for ${ip}, serving the app on ${url(scheme, "localhost", listenPort)}`];
  if (!quiet)
    for (const a of lanAddresses) lines.push(`  on the LAN: ${url(scheme, a, listenPort)}`);
  if (scheme === "http")
    lines.push("  (plain HTTP: video plays on localhost only; see README for HTTPS)");
  return lines;
}

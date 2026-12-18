import { expect, test } from "vitest";
import { isLoopback, parseOptions, startupLines } from "./cli.ts";

test("positional arguments and their defaults", () => {
  expect(parseOptions([], {})).toEqual({
    ip: "192.168.0.1",
    clientId: "00:11:22:33:44:55",
    rtspPort: 554,
    host: "0.0.0.0",
    listenPort: 8080,
    quiet: false,
  });
  expect(parseOptions(["10.0.0.5", "aa:bb:cc:dd:ee:ff", "8554", "9000"], {})).toMatchObject({
    ip: "10.0.0.5",
    clientId: "aa:bb:cc:dd:ee:ff",
    rtspPort: 8554,
    listenPort: 9000,
  });
});

test("--host and --quiet go before or after the positionals", () => {
  expect(parseOptions(["--host", "127.0.0.1", "10.0.0.5"], {})).toMatchObject({
    ip: "10.0.0.5",
    host: "127.0.0.1",
  });
  expect(parseOptions(["10.0.0.5", "--host=::1", "--quiet"], {})).toMatchObject({
    ip: "10.0.0.5",
    host: "::1",
    quiet: true,
  });
});

test("RELAY_HOST and RELAY_QUIET apply only when the flags are absent", () => {
  const env = { RELAY_HOST: "127.0.0.1", RELAY_QUIET: "1" };
  expect(parseOptions([], env)).toMatchObject({ host: "127.0.0.1", quiet: true });
  expect(parseOptions(["--host", "192.168.1.20"], env).host).toBe("192.168.1.20");
  expect(parseOptions([], { RELAY_HOST: "", RELAY_QUIET: "0" })).toMatchObject({
    host: "0.0.0.0",
    quiet: false,
  });
});

test("bad input throws", () => {
  expect(() => parseOptions(["--port", "1"], {})).toThrow();
  expect(() => parseOptions(["--host"], {})).toThrow();
  expect(() => parseOptions(["--host="], {})).toThrow(/--host/);
  expect(() => parseOptions(["a", "b", "c", "d", "e"], {})).toThrow(/too many/);
  expect(() => parseOptions(["a", "b", "554x"], {})).toThrow(/rtsp-port/);
  expect(() => parseOptions(["a", "b", "554", "70000"], {})).toThrow(/listen-port/);
});

test("loopback addresses", () => {
  for (const h of ["127.0.0.1", "127.1.2.3", "::1", "localhost", "::ffff:127.0.0.1"]) {
    expect(isLoopback(h), h).toBe(true);
  }
  for (const h of ["0.0.0.0", "::", "192.168.1.20", "fe80::1", "mymac.local"]) {
    expect(isLoopback(h), h).toBe(false);
  }
});

const LAN = ["192.168.1.20", "10.0.0.2"];
const base = { ip: "192.168.0.1", host: "0.0.0.0", listenPort: 8080, quiet: false };

test("on every interface: localhost and the LAN addresses", () => {
  expect(startupLines(base, "http", LAN)).toEqual([
    "Relay for 192.168.0.1, serving the app on http://localhost:8080/",
    "  on the LAN: http://192.168.1.20:8080/",
    "  on the LAN: http://10.0.0.2:8080/",
    "  (plain HTTP: video plays on localhost only; see README for HTTPS)",
  ]);
  expect(startupLines({ ...base, host: "::" }, "https", LAN)).toHaveLength(3);
});

test("quiet drops the LAN addresses", () => {
  expect(startupLines({ ...base, quiet: true }, "https", LAN)).toEqual([
    "Relay for 192.168.0.1, serving the app on https://localhost:8080/",
  ]);
});

test("on a loopback address: the bound URL and no LAN addresses", () => {
  expect(startupLines({ ...base, host: "127.0.0.1" }, "http", LAN)).toEqual([
    "Relay for 192.168.0.1, serving the app on http://127.0.0.1:8080/",
  ]);
  expect(startupLines({ ...base, host: "::1", listenPort: 9000 }, "https", LAN)).toEqual([
    "Relay for 192.168.0.1, serving the app on https://[::1]:9000/",
  ]);
});

test("on one LAN address: that address only", () => {
  expect(startupLines({ ...base, host: "192.168.1.20" }, "http", LAN)).toEqual([
    "Relay for 192.168.0.1, serving the app on http://192.168.1.20:8080/",
    "  (plain HTTP: video plays on localhost only; see README for HTTPS)",
  ]);
});

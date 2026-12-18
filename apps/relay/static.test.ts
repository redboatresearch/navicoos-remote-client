import { once } from "node:events";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import type net from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { resolveStatic, serveStatic } from "./static.ts";

const root = mkdtempSync(path.join(os.tmpdir(), "relay-static-"));
const empty = mkdtempSync(path.join(os.tmpdir(), "relay-empty-"));
let server: http.Server;
let base = "";

beforeAll(async () => {
  writeFileSync(path.join(root, "index.html"), "<!doctype html><title>app</title>");
  writeFileSync(path.join(root, "app.js"), "console.log(1)");
  server = http.createServer((req, res) => {
    const dir = req.headers["x-root"] === "empty" ? empty : root;
    serveStatic(dir, req, res).catch(() => res.end());
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = `http://127.0.0.1:${(server.address() as net.AddressInfo).port}`;
});

afterAll(() => {
  server.close();
  rmSync(root, { recursive: true });
  rmSync(empty, { recursive: true });
});

test("resolveStatic keeps every path inside the root", () => {
  expect(resolveStatic(root, "/")).toBe(path.join(root, "index.html"));
  expect(resolveStatic(root, "/assets/a.js")).toBe(path.join(root, "assets/a.js"));
  expect(resolveStatic(root, "/../secret")).toBe(path.join(root, "secret"));
  expect(resolveStatic(root, "/%2e%2e/%2e%2e/etc/passwd")).toBe(path.join(root, "etc/passwd"));
  expect(resolveStatic(root, "/a%00b")).toBeNull();
  expect(resolveStatic(root, "/%E0%A4%A")).toBeNull();
});

test("serves index.html for / and files with their content type", async () => {
  const index = await fetch(`${base}/`);
  expect(index.status).toBe(200);
  expect(index.headers.get("content-type")).toBe("text/html;charset=UTF-8");
  expect(index.headers.get("cache-control")).toBe("no-cache");
  expect(await index.text()).toContain("<title>app</title>");

  const js = await fetch(`${base}/app.js`);
  expect(js.headers.get("content-type")).toBe("text/javascript;charset=UTF-8");
  expect(await js.text()).toBe("console.log(1)");
});

test("missing files are 404 and other methods 405", async () => {
  expect((await fetch(`${base}/nope.js`)).status).toBe(404);
  expect((await fetch(`${base}/..%2f..%2fetc%2fpasswd`)).status).toBe(404);
  expect((await fetch(`${base}/`, { method: "POST" })).status).toBe(405);
});

test("before the app is built every page says how to build it", async () => {
  const res = await fetch(`${base}/`, { headers: { "x-root": "empty" } });
  expect(res.status).toBe(503);
  expect(await res.text()).toContain("mise run build");
});

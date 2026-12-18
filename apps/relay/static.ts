// Serves the built web app (apps/web/dist) as static files.
//
// Only files inside the root are served; "/" is index.html. Before the app has
// been built the relay still starts, and every page answers with a short note
// saying how to build it.

import { access, readFile } from "node:fs/promises";
import type http from "node:http";
import path from "node:path";

/** apps/web/dist, next to this app in the workspace. */
export const WEB_DIST = path.resolve(import.meta.dirname, "../web/dist");

const TYPES: Record<string, string> = {
  ".html": "text/html;charset=UTF-8",
  ".js": "text/javascript;charset=UTF-8",
  ".css": "text/css;charset=UTF-8",
  ".json": "application/json",
  ".map": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain;charset=UTF-8",
};

const NOT_BUILT =
  "The web app has not been built yet.\n\n" +
  "Build it, then reload this page:\n\n" +
  "    mise run build\n\n" +
  "For development, use `mise run dev` and open the Vite server instead.\n";

/** The file under `root` that `pathname` names, or null if it would leave `root`. */
export function resolveStatic(root: string, pathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes("\0")) return null;
  const rel = decoded.endsWith("/") ? `${decoded}index.html` : decoded;
  const file = path.join(root, path.posix.normalize(rel));
  return file.startsWith(root + path.sep) ? file : null;
}

function text(res: http.ServerResponse, status: number, body: string): void {
  res.writeHead(status, { "Content-Type": "text/plain;charset=UTF-8" });
  res.end(body);
}

/** Answer a GET or HEAD for a file under `root`. */
export async function serveStatic(
  root: string,
  req: http.IncomingMessage,
  res: http.ServerResponse,
): Promise<void> {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" });
    res.end();
    return;
  }
  const { pathname } = new URL(req.url ?? "/", "http://localhost");
  const file = resolveStatic(root, pathname);
  if (!file) return text(res, 404, "not found");

  let body: Buffer;
  try {
    body = await readFile(file);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== "ENOENT" && code !== "EISDIR") throw err;
    if (!(await exists(path.join(root, "index.html")))) return text(res, 503, NOT_BUILT);
    return text(res, 404, "not found");
  }
  res.writeHead(200, {
    "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream",
    "Content-Length": body.length,
    // Vite puts a content hash in every name under assets/; index.html must be refetched.
    "Cache-Control": pathname.startsWith("/assets/")
      ? "public, max-age=31536000, immutable"
      : "no-cache",
  });
  res.end(req.method === "HEAD" ? undefined : body);
}

async function exists(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

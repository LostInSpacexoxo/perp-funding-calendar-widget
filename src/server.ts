import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { once } from "node:events";
import { snapshot, type Options } from "./feed.js";
import { selection, type Snapshot } from "./math.js";

interface ServerOptions extends Options {
  refreshMs?: number;
  port?: number;
}

export async function serve(
  { symbols, exchanges, refreshMs = 60000, port = 3000 }: ServerOptions = {},
  load = snapshot,
) {
  const filters = selection(symbols, exchanges);
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw Error("Invalid port");
  if (!Number.isSafeInteger(refreshMs) || refreshMs < 1000)
    throw Error("Refresh must be at least 1000 ms");
  const [html, script] = await Promise.all([
    readFile(new URL("../demo/index.html", import.meta.url), "utf8"),
    readFile(new URL("./widget.js", import.meta.url)),
  ]);
  const page = html
    .replace(
      "<perp-funding-calendar",
      `<perp-funding-calendar src="/api/calendar.json" symbols="${filters.symbols}" exchanges="${filters.exchanges}" refresh-ms="${refreshMs}"`,
    )
    .replace("../dist/widget.js", "/dist/widget.js");
  // Refresh on demand and share one in-flight request between viewers.
  let pending: Promise<Snapshot> | undefined;
  let cache: Snapshot | undefined;
  let expires = 0;
  async function current() {
    if (cache && Date.now() < expires) return cache;
    pending ??= load(filters)
      .then((data) => {
        cache = data;
        expires = Date.now() + refreshMs;
        return data;
      })
      .finally(() => {
        pending = undefined;
      });
    return pending;
  }
  const server = createServer(async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { Allow: "GET, HEAD" }).end();
      return;
    }
    const route = req.url?.split("?")[0];
    try {
      switch (route) {
        case "/":
        case "/demo/":
        case "/demo/index.html":
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          res.end(page);
          break;
        case "/dist/widget.js":
          res.setHeader("Content-Type", "text/javascript; charset=utf-8");
          res.end(script);
          break;
        case "/api/calendar.json":
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(await current()));
          break;
        default:
          res.writeHead(404).end();
      }
    } catch {
      res.writeHead(503).end();
    }
  });
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  return server;
}

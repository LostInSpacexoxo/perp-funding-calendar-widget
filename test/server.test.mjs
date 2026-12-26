import test from "node:test";
import { once } from "node:events";
import { spawn, execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { serve } from "../dist/index.js";
import { collect } from "../dist/feed.js";
import { loopback } from "./loopback.mjs";

test("loopback server exposes the demo, bundle and a shared SDK-backed cache", async (t) => {
  let calls = 0;
  const sdk = await loopback(t, (path) => {
    assert.equal(path, "/info");
    calls++;
    return [{ universe: [{ name: "BTC" }] }, [{ funding: "0.00001" }]];
  });
  const server = await serve(
    { symbols: ["BTC"], exchanges: ["hyperliquid"], port: 0 },
    (opts) => collect(opts, Date.now(), sdk),
  );
  t.after(() => server.close());
  const get = (path, init) =>
    fetch("http://127.0.0.1:" + server.address().port + path, init);
  for (const path of ["/", "/demo/index.html"]) {
    const page = await (await get(path)).text();
    assert.match(
      page,
      /<perp-funding-calendar src="\/api\/calendar.json" symbols="BTC" exchanges="hyperliquid"/,
    );
    assert.match(page, /src="\/dist\/widget.js"/);
  }
  assert.match(await (await get("/dist/widget.js")).text(), /customElements/);
  assert.equal(calls, 0);
  const endpoint = "/api/calendar.json";
  const results = await Promise.all([get(endpoint), get(endpoint)]);
  for (const response of [...results, await get(endpoint)]) {
    assert.equal(response.headers.get("access-control-allow-origin"), "*");
    const { rows } = await response.json();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].apr, "0.0876");
  }
  assert.equal(calls, 1);
  assert.equal((await get("/package.json")).status, 404);
  assert.equal((await get(endpoint, { method: "POST" })).status, 405);
});
test("CLI offline table, JSON and file output", async (t) => {
  const temp = await mkdtemp(join(tmpdir(), "calendar-"));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const run = (...args) =>
    execFileSync(
      process.execPath,
      [
        "dist/cli.js",
        "snapshot",
        "--demo",
        "--symbols",
        "BTC",
        "--exchanges",
        "binance",
        ...args,
      ],
      { encoding: "utf8" },
    );
  assert.match(run(), /BTC +Binance +\+0.0100% +8h .+\+10.95%/);
  assert.equal(JSON.parse(run("--json")).rows[0].exchange, "binance");
  const path = join(temp, "out.json");
  run("--out", path);
  assert.equal(JSON.parse(await readFile(path, "utf8")).rows.length, 1);
});
test(
  "CLI accepts an ephemeral port and exits cleanly on SIGINT",
  { timeout: 10000 },
  async (t) => {
    const child = spawn(process.execPath, [
      "dist/cli.js",
      "serve",
      "--port",
      "0",
      "--symbols",
      "ETH",
      "--refresh-ms",
      "5000",
    ]);
    t.after(() => child.kill());
    const [message] = await once(child.stdout, "data");
    const url = String(message).trim().split(" ").at(-1);
    const html = await (await fetch(url)).text();
    assert.match(html, /symbols="ETH".*refresh-ms="5000"/);
    const exit = once(child, "exit");
    child.kill("SIGINT");
    assert.deepEqual(await exit, [0, null]);
  },
);

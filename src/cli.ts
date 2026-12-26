#!/usr/bin/env node
import { parseArgs } from "node:util";
import { writeFile } from "node:fs/promises";
import { snapshot } from "./feed.js";
import { serve } from "./server.js";
import { demoSnapshot } from "./demo.js";
import {
  HOUR,
  exchanges,
  venues,
  countdown,
  percent,
  type Snapshot,
} from "./math.js";

const help = `perp-funding-calendar 0.1.0

  snapshot [--json | --out FILE] [--demo]
  serve [--port 3000] [--refresh-ms 60000]

Both commands accept --symbols BTC,ETH and --exchanges ${venues.join(",")}
Default: all ten venues, public market data only. Times are UTC.
--demo generates offline sample data. --out writes JSON.
`;
function table({ rows, generatedAt }: Snapshot) {
  const lines = [
    [
      "Symbol",
      "Exchange",
      "Funding",
      "Interval",
      "Next UTC",
      "Countdown",
      "APR",
    ],
    ...rows.map((r) => [
      r.symbol,
      exchanges[r.exchange],
      ...(r.status === "missing"
        ? ["missing", "-", "-", "-", "-"]
        : [
            percent(r.rate, 4),
            r.intervalMs / HOUR + "h",
            new Date(r.nextAt).toISOString().slice(0, 16).replace("T", " ") +
              (r.derived ? "*" : ""),
            countdown(r.nextAt, generatedAt),
            percent(r.apr, 2),
          ]),
    ]),
  ];
  const widths = lines[0].map((_, i) =>
    Math.max(...lines.map((line) => line[i].length)),
  );
  return (
    lines
      .map((line) =>
        line
          .map((v, i) => v.padEnd(widths[i]))
          .join("  ")
          .trimEnd(),
      )
      .join("\n") +
    (rows.some((r) => r.status === "ok" && r.derived)
      ? "\n* Derived settlement"
      : "")
  );
}

async function main() {
  const { values: v, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: "boolean", short: "h" },
      symbols: { type: "string" },
      exchanges: { type: "string" },
      json: { type: "boolean" },
      demo: { type: "boolean" },
      out: { type: "string" },
      port: { type: "string" },
      "refresh-ms": { type: "string" },
    },
  });
  if (v.help || process.argv.length === 2) {
    console.log(help);
    return;
  }
  const [command] = positionals;
  const options = {
    symbols: v.symbols?.split(","),
    exchanges: v.exchanges?.split(","),
  };
  if (positionals.length !== 1) throw Error(help);
  if (
    command === "snapshot" &&
    v.port === undefined &&
    v["refresh-ms"] === undefined
  ) {
    const data = v.demo
      ? demoSnapshot(Date.now(), options.symbols, options.exchanges)
      : await snapshot(options);
    if (v.out !== undefined)
      await writeFile(v.out, JSON.stringify(data, null, 2) + "\n");
    else console.log(v.json ? JSON.stringify(data, null, 2) : table(data));
    if (data.rows.every((row) => row.status === "missing"))
      process.exitCode = 1;
  } else if (command === "serve" && !v.demo && !v.json && v.out === undefined) {
    const server = await serve({
      ...options,
      port: Number(v.port ?? 3000),
      refreshMs: Number(v["refresh-ms"] ?? 60000),
    });
    const address = server.address();
    if (address && typeof address !== "string")
      console.log("Calendar at http://127.0.0.1:" + address.port);
    const close = () => server.close();
    process.once("SIGINT", close);
    process.once("SIGTERM", close);
  } else throw Error(help);
}
main().catch((error) => {
  console.error(
    error.code?.startsWith("ERR_PARSE_ARGS")
      ? "Invalid arguments. See --help"
      : error.message,
  );
  process.exitCode = 1;
});

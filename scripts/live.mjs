import { execFileSync } from "node:child_process";

if (process.env.FUNDING_CALENDAR_LIVE_DATA !== "1") {
  console.error(
    "Set FUNDING_CALENDAR_LIVE_DATA=1 to request public exchange data.",
  );
  process.exit(2);
}
execFileSync("npm", ["run", "build"], { stdio: "inherit" });
const { snapshot, schedule, venues } = await import("../dist/index.js");
const data = await snapshot();
const now = Date.now();
const calendar = data.rows.map((row) => ({
  exchange: row.exchange,
  symbol: row.symbol,
  apr: row.apr,
  settlements:
    row.status === "ok" && row.nextAt > now
      ? schedule(row, now).map((t) => new Date(t).toISOString())
      : [],
}));
console.table(
  calendar.map(({ exchange, symbol, apr, settlements }) => ({
    exchange,
    symbol,
    apr,
    next: settlements[0],
    count: settlements.length,
  })),
);
for (const venue of venues) {
  if (
    !calendar.some((row) => row.exchange === venue && row.settlements.length)
  ) {
    console.error("No usable funding data for " + venue);
    process.exitCode = 1;
  }
}

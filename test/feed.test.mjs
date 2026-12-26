import test from "node:test";
import assert from "node:assert/strict";
import { loopback } from "./loopback.mjs";
import { collect } from "../dist/feed.js";
import { HOUR, venues } from "../dist/math.js";

const now = Date.parse("2026-01-01T04:30:00Z");
const next = Date.parse("2026-01-01T08:00:00Z");
const hourly = now + HOUR / 2;
const fixtures = {
  "/futures/usdt/contracts/BTC_USDT": {
    funding_rate: "0.0001",
    funding_interval: 28800,
    funding_next_apply: next / 1000,
  },
  "/api/v1/contracts/XBTUSDTM": {
    code: "200000",
    data: {
      fundingFeeRate: -0.0001,
      currentFundingRateGranularity: 4 * HOUR,
      fundingRateGranularity: 8 * HOUR,
      nextFundingRateDateTime: next,
    },
  },
  "/api/v2": { jsonrpc: "2.0", id: 1, result: { current_funding: 0.0001 } },
  "/info": [
    { universe: [{ name: "ETH" }, { name: "BTC" }] },
    [{ funding: "0" }, { funding: "0.00001" }],
  ],
  "/derivatives/api/v3/tickers": {
    result: "success",
    tickers: [
      { symbol: "PF_XBTUSD", relativeFundingRate: -0.00001, fundingRate: -1 },
    ],
  },
  "/linear-swap-api/v1/swap_funding_rate": {
    status: "ok",
    data: {
      funding_time: String(next),
      funding_rate: "0.0002",
      next_funding_time: null,
    },
  },
  "/linear-swap-api/v1/swap_historical_funding_rate": {
    status: "ok",
    data: { data: [{ funding_time: String(next - 4 * HOUR) }] },
  },
  "/fapi/v1/premiumIndex": { lastFundingRate: "0.0003", nextFundingTime: next },
  "/fapi/v1/fundingInfo": [{ symbol: "BTCUSDT", fundingIntervalHours: 4 }],
  "/v5/market/tickers": {
    retCode: 0,
    result: {
      list: [
        {
          fundingRate: "0.0004",
          fundingIntervalHour: "8",
          nextFundingTime: String(next),
        },
      ],
    },
  },
  "/api/v5/public/funding-rate": {
    code: "0",
    msg: "",
    data: [
      {
        fundingRate: "0.0005",
        fundingTime: String(next),
        nextFundingTime: String(next + 8 * HOUR),
      },
    ],
  },
  "/api/v2/mix/market/current-fund-rate": {
    code: "00000",
    data: [
      {
        fundingRate: "-0.0006",
        fundingRateInterval: "1",
        nextUpdate: String(hourly),
      },
    ],
  },
};
test("ten public SDK feeds, no private calls, interval units and settlement selection", async (t) => {
  const paths = [];
  const base = await loopback(t, (path, headers, body, query) => {
    paths.push(path);
    assert.doesNotMatch(
      Object.keys(headers).join(),
      /authorization|api-?key|signature|access-key/i,
    );
    assert.equal(query.has("signature"), false);
    if (path === "/info")
      assert.equal(JSON.parse(body).type, "metaAndAssetCtxs");
    if (path === "/api/v2")
      assert.equal(
        JSON.parse(body).params.instrument_name,
        "BTC_USDC-PERPETUAL",
      );
    return fixtures[path];
  });
  const result = await collect({ symbols: ["btc"] }, now, base);
  assert.deepEqual(paths.sort(), Object.keys(fixtures).sort());
  assert.deepEqual(
    result.rows.map((r) => r.exchange),
    venues,
  );
  assert.deepEqual(
    result.rows.map((r) => [r.rate, r.intervalMs / HOUR, r.nextAt, r.apr]),
    [
      ["0.0001", 8, next, "0.1095"],
      ["-0.0001", 4, next, "-0.219"],
      ["0.0003", 24, next, "0.1095"],
      ["0.00001", 1, hourly, "0.0876"],
      ["-0.00001", 1, hourly, "-0.0876"],
      ["0.0002", 4, next, "0.438"],
      ["0.0003", 4, next, "0.657"],
      ["0.0004", 8, next, "0.438"],
      ["0.0005", 8, next, "0.5475"],
      ["-0.0006", 1, hourly, "-5.256"],
    ],
  );
});
test("missing and unsupported markets stay isolated", async (t) => {
  const base = await loopback(t, (path) => fixtures[path]);
  const { rows } = await collect(
    { symbols: ["ETH", "OTHER"], exchanges: ["hyperliquid", "gate.io"] },
    now,
    base,
  );
  assert.deepEqual(
    rows.map((r) => r.status),
    ["ok", "missing", "missing", "missing"],
  );
  assert.equal(rows[0].rate, "0");
});

test("fallback units, aliases and inferred boundaries", async (t) => {
  const base = await loopback(t, (path) => {
    switch (path) {
      case "/derivatives/api/v3/tickers":
        return {
          result: "success",
          tickers: [
            { symbol: "pf_btcusd", fundingRate: 1, indexPrice: 100000 },
          ],
        };
      case "/api/v1/contracts/XBTUSDTM":
        return {
          code: "200000",
          data: {
            fundingFeeRate: 0.00001,
            fundingRateGranularity: HOUR,
            nextFundingRateTime: HOUR / 2,
          },
        };
      case "/v5/market/tickers":
        return { retCode: 0, result: { list: [{ fundingRate: "0.00001" }] } };
      case "/v5/market/instruments-info":
        return { retCode: 0, result: { list: [{ fundingInterval: 60 }] } };
      case "/fapi/v1/fundingInfo":
        return [];
      default:
        return fixtures[path];
    }
  });
  const { rows } = await collect(
    { symbols: ["BTC"], exchanges: ["kraken", "kucoin", "bybit", "binance"] },
    now,
    base,
  );
  assert.deepEqual(
    rows.slice(0, 3).map((r) => [r.apr, r.nextAt, r.derived]),
    [
      ["0.0876", hourly, true],
      ["0.0876", hourly, false],
      ["0.0876", hourly, true],
    ],
  );
  assert.equal(rows[3].intervalMs, 8 * HOUR);
});

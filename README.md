# perp-funding-calendar-widget

Compare perpetual funding rates, simple annualized APR and upcoming settlements across ten exchanges. The standalone `<perp-funding-calendar>` element runs in Shadow DOM. Only the Node.js feed uses exchange SDKs. Public data only, with no API keys, trading or telemetry.

## Install and run

Use Node.js 20 or newer. From npm, install the library or run the CLI directly.

```sh
npm install perp-funding-calendar-widget
npx perp-funding-calendar-widget snapshot --symbols BTC,ETH
npx perp-funding-calendar-widget snapshot --exchanges binance,bybit --json
npx perp-funding-calendar-widget snapshot --out snapshot.json
npx perp-funding-calendar-widget serve --port 3000 --symbols BTC,ETH --refresh-ms 60000
```

From GitHub, build once and run the local CLI.

```sh
git clone https://github.com/LostInSpacexoxo/perp-funding-calendar-widget.git
cd perp-funding-calendar-widget
npm ci --ignore-scripts
npm run build
node dist/cli.js snapshot --demo
node dist/cli.js serve
```

Open [the local demo](http://127.0.0.1:3000/) while serving. The loopback server shares one cached snapshot across requests to `/api/calendar.json` and refreshes on demand after the configured interval (minimum 1000 ms). Any origin can read it. Stop with Ctrl+C. Both commands default to BTC and ETH on all venues. Use comma-separated base symbols and exchange IDs. A snapshot with no usable markets exits 1.

Output captured from `node dist/cli.js snapshot --demo --symbols BTC --exchanges binance,hyperliquid,okx` using bundled sample rates and the system clock. Omit `--demo` for live data.

```text
Symbol  Exchange     Funding   Interval  Next UTC          Countdown  APR
BTC     Binance      +0.0100%  8h        2026-12-26 08:00  03:57:50   +10.95%
BTC     Hyperliquid  +0.0018%  1h        2026-12-26 05:00  00:57:50   +15.77%
BTC     OKX          -0.0032%  8h        2026-12-26 08:00  03:57:50   -3.50%
```

## Embed

Open `demo/index.html` directly after building for an offline preview. With the local server running, use either snippet.

```html
<script defer src="http://127.0.0.1:3000/dist/widget.js"></script>
<perp-funding-calendar
  symbols="BTC,ETH"
  exchanges="binance,okx,hyperliquid"
  theme="light"
  src="http://127.0.0.1:3000/api/calendar.json"
  refresh-ms="60000"
></perp-funding-calendar>
```

```html
<iframe
  title="Perpetual funding calendar"
  src="http://127.0.0.1:3000/demo/index.html"
  width="100%"
  height="900"
></iframe>
```

For a hosted page, copy `dist/widget.js` and your snapshot to a web server and replace the local URLs. Cross-origin JSON needs CORS. Omit `exchanges` to show all ten. Set `theme="dark"` for dark mode. Set `refresh-ms="0"` to fetch once. The clock ticks every second independently of polling.

Without `src` the widget uses deterministic samples. For inline data, assign a parsed snapshot to the element's `snapshot` property. It takes precedence over `src` until cleared with `undefined`.

```html
<script src="./dist/widget.js"></script>
<perp-funding-calendar
  id="rates"
  symbols="BTC"
  exchanges="gateio"
></perp-funding-calendar>
<script>
  document.getElementById("rates").snapshot = {
    generatedAt: Date.now(),
    rows: [
      {
        symbol: "BTC",
        exchange: "gateio",
        status: "ok",
        rate: "0.0001",
        intervalMs: 28800000,
        nextAt: (Math.floor(Date.now() / 28800000) + 1) * 28800000,
        derived: true,
      },
    ],
  };
</script>
```

## Node ESM

```js
import { snapshot, schedule } from "perp-funding-calendar-widget";

const data = await snapshot({
  symbols: ["BTC"],
  exchanges: ["gateio", "kraken"],
});
for (const row of data.rows) {
  if (row.status === "ok") {
    console.log(row.exchange, row.apr, schedule(row, data.generatedAt));
  }
}
```

The `/math` export contains the pure helpers. Timestamps and intervals use milliseconds. Rates and APRs are decimal fractions serialized as strings. Simple APR is `rate × (365 × 24 hours / interval)`, using decimal arithmetic without compounding. The display rounds percentages. Projections assume an unchanged rate and interval. The schedule covers `(now, now + 24h]`.

Asterisks indicate derived or projected settlement times. Without a venue timestamp the feed calculates the next UTC interval boundary. The widget marks data stale after five minutes, a failed refresh or a missed settlement. It excludes stale and missing markets from APR highlights. Unsupported symbols, invalid responses, throttling and regional restrictions can produce `status: "missing"` for individual markets.

## Exchange feeds

The project uses the Siebly SDKs because they make signing, types and reconnects easy to use. It preserves their default broker, referral and channel settings. The Hyperliquid SDK specifies referral code `SIEBLY` and a 0.1% builder fee for applicable trading activity. This calendar only reads public market data.

| ID          | SDK                                                                                                                  | Market and interval                                                                                                                                                                                                                                                                   |
| ----------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| gateio      | [npm](https://www.npmjs.com/package/gateio-api) · [GitHub](https://github.com/sieblyio/gateio-api)                   | Gate.io USDT contract, interval and application time in seconds                                                                                                                                                                                                                       |
| kucoin      | [npm](https://www.npmjs.com/package/kucoin-api) · [GitHub](https://github.com/sieblyio/kucoin-api)                   | KuCoin USDT contract, current granularity and absolute time or remaining milliseconds                                                                                                                                                                                                 |
| coinbase    | [npm](https://www.npmjs.com/package/coinbase-api) · [GitHub](https://github.com/sieblyio/coinbase-api)               | Coinbase [Global USDC perpetuals](https://docs.cdp.coinbase.com/coinbase-app/advanced-trade-apis/guides/derivatives/technical), current 8h rate multiplied by three for [daily settlement at 08:00 UTC](https://help.coinbase.com/en/coinbase/derivatives/global-derivatives-funding) |
| hyperliquid | [npm](https://www.npmjs.com/package/@siebly/hyperliquid-api) · [GitHub](https://github.com/sieblyio/hyperliquid-api) | Hyperliquid perp asset context, hourly UTC projection                                                                                                                                                                                                                                 |
| kraken      | [npm](https://www.npmjs.com/package/@siebly/kraken-api) · [GitHub](https://github.com/sieblyio/kraken-api)           | Kraken USD perpetual, hourly UTC projection. If the relative rate is absent, estimate it from absolute funding divided by index or mark price                                                                                                                                         |
| htx         | [npm](https://www.npmjs.com/package/@siebly/htx-api) · [GitHub](https://github.com/sieblyio/htx-api)                 | HTX linear swap, interval from adjacent funding times or latest history                                                                                                                                                                                                               |
| binance     | [npm](https://www.npmjs.com/package/binance) · [GitHub](https://github.com/sieblyio/binance)                         | Binance USD-M mark price, adjusted interval or 8h default                                                                                                                                                                                                                             |
| bybit       | [npm](https://www.npmjs.com/package/bybit-api) · [GitHub](https://github.com/sieblyio/bybit-api)                     | Bybit linear ticker hours or instrument minutes                                                                                                                                                                                                                                       |
| okx         | [npm](https://www.npmjs.com/package/okx-api) · [GitHub](https://github.com/sieblyio/okx-api)                         | OKX USDT swap, difference between consecutive funding times                                                                                                                                                                                                                           |
| bitget      | [npm](https://www.npmjs.com/package/bitget-api) · [GitHub](https://github.com/sieblyio/bitget-api)                   | Bitget USDT futures, current funding interval in hours                                                                                                                                                                                                                                |

## Verification

```sh
npm run typecheck
npm run build
npm run lint
npm test
npm run verify:package
```

Offline tests route all ten SDKs to loopback fixtures, including signed requests with ephemeral test material. Package verification installs a temporary tarball with scripts disabled.

`npm run test:live` exits 2 unless explicitly enabled. `FUNDING_CALENDAR_LIVE_DATA=1 npm run test:live` contacts public exchange APIs and fails if any venue lacks a usable upcoming settlement for both BTC and ETH.

[MIT license](LICENSE)

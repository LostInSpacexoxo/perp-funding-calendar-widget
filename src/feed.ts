import { RestClient as Gate } from "gateio-api";
import { FuturesClient as KuCoin } from "kucoin-api";
import { CBAdvancedTradeGlobalClient as Coinbase } from "coinbase-api";
import { RestClient as Hyperliquid } from "@siebly/hyperliquid-api";
import { DerivativesClient as Kraken } from "@siebly/kraken-api";
import { FuturesClient as HTX } from "@siebly/htx-api";
import { USDMClient as Binance } from "binance";
import { RestClientV5 as Bybit } from "bybit-api";
import { RestClient as OKX } from "okx-api";
import { RestClientV2 as Bitget } from "bitget-api";
import Big from "big.js";
import {
  DAY,
  HOUR,
  normalize,
  nextBoundary,
  selection,
  type Exchange,
  type Quote,
  type Row,
  type Snapshot,
} from "./math.js";

export interface Options {
  symbols?: string[];
  exchanges?: string[];
}
type Source = (symbol: string) => Promise<Quote>;
const xbt = (symbol: string) => (symbol === "BTC" ? "XBT" : symbol);

// One set of clients per snapshot. Only selected venues make requests.
function sources(now: number, baseUrl?: string): Record<Exchange, Source> {
  const options = baseUrl ? { baseUrl } : {};
  const network = { timeout: 10000 };
  const gate = new Gate(options, network);
  const kucoin = new KuCoin(options, network);
  const coinbase = new Coinbase(options, network);
  const hyper = new Hyperliquid(options, network);
  const kraken = new Kraken(options, network);
  const htx = new HTX(options, network);
  const binance = new Binance({ ...options, disableTimeSync: true }, network);
  const bybit = new Bybit(options, network);
  const okx = new OKX(options, network);
  const bitget = new Bitget(options, network);
  let markets: ReturnType<typeof kraken.getTickers> | undefined;
  let contexts: ReturnType<typeof hyper.getPerpAssetContexts> | undefined;
  let intervals: ReturnType<typeof binance.getFundingRates> | undefined;
  return {
    async gateio(s) {
      const d = await gate.getFuturesContract({
        settle: "usdt",
        contract: s + "_USDT",
      });
      return {
        rate: d.funding_rate!,
        intervalMs: Number(d.funding_interval) * 1000,
        nextAt: d.funding_next_apply ? d.funding_next_apply * 1000 : undefined,
      };
    },
    async kucoin(s) {
      const { data: d } = await kucoin.getSymbol({ symbol: xbt(s) + "USDTM" });
      // The public payload also carries an absolute timestamp in newer responses.
      const at =
        "nextFundingRateDateTime" in d
          ? Number(d.nextFundingRateDateTime)
          : undefined;
      return {
        rate: d.fundingFeeRate,
        intervalMs: d.currentFundingRateGranularity || d.fundingRateGranularity,
        nextAt:
          at ??
          (d.nextFundingRateTime
            ? now + Number(d.nextFundingRateTime)
            : undefined),
      };
    },
    async coinbase(s) {
      const d = await coinbase.getTicker({
        instrument_name: s + "_USDC-PERPETUAL",
      });
      // Global Derivatives accrues at the 8h quote and settles at 08:00 UTC.
      return {
        rate: new Big(d.current_funding!).times(3).toFixed(),
        intervalMs: DAY,
        nextAt: nextBoundary(now, DAY, 8 * HOUR),
      };
    },
    async hyperliquid(s) {
      const [meta, data] = await (contexts ??= hyper.getPerpAssetContexts());
      const i = meta.universe.findIndex(
        (asset) => asset.name === s && !asset.isDelisted,
      );
      return { rate: data[i].funding, intervalMs: HOUR };
    },
    async kraken(s) {
      const { tickers } = await (markets ??= kraken.getTickers());
      const names = ["PF_" + xbt(s) + "USD", "PF_" + s + "USD"];
      const d = tickers.find((t) => names.includes(t.symbol.toUpperCase()));
      if (!d || d.suspended) throw Error("No active contract");
      // Older tickers only report the absolute amount. Approximate the
      // relative rate with the index price at snapshot time in that case.
      const rate =
        d.relativeFundingRate ??
        new Big(d.fundingRate!).div(d.indexPrice ?? d.markPrice).toFixed();
      return { rate, intervalMs: HOUR };
    },
    async htx(s) {
      const contract_code = s + "-USDT";
      const { data: d } = await htx.getLinearSwapFundingRate({ contract_code });
      const nextAt = Number(d.funding_time);
      let intervalMs = Number(d.next_funding_time) - nextAt;
      if (!(intervalMs > 0)) {
        const history = await htx.getLinearSwapHistoricalFundingRate({
          contract_code,
          page_size: 2,
        });
        const last = history.data.data.find(
          (r) => Number(r.funding_time) < nextAt,
        );
        intervalMs = nextAt - Number(last?.funding_time);
      }
      return { rate: d.funding_rate, intervalMs, nextAt };
    },
    async binance(s) {
      const symbol = s + "USDT";
      const [d, adjustments] = await Promise.all([
        binance.getMarkPrice({ symbol }),
        (intervals ??= binance.getFundingRates()),
      ]);
      const hours =
        adjustments.find((r) => r.symbol === symbol)?.fundingIntervalHours ?? 8;
      return {
        rate: d.lastFundingRate,
        intervalMs: hours * HOUR,
        nextAt: d.nextFundingTime,
      };
    },
    async bybit(s) {
      const symbol = s + "USDT";
      const { result } = await bybit.getTickers({ category: "linear", symbol });
      const d = result.list[0];
      const intervalMs = d.fundingIntervalHour
        ? Number(d.fundingIntervalHour) * HOUR
        : Number(
            (await bybit.getInstrumentsInfo({ category: "linear", symbol }))
              .result.list[0].fundingInterval,
          ) * 60000;
      return {
        rate: d.fundingRate,
        intervalMs,
        nextAt: d.nextFundingTime ? Number(d.nextFundingTime) : undefined,
      };
    },
    async okx(s) {
      const [d] = await okx.getFundingRate({ instId: s + "-USDT-SWAP" });
      return {
        rate: d.fundingRate,
        intervalMs: Number(d.nextFundingTime) - Number(d.fundingTime),
        nextAt: Number(d.fundingTime),
      };
    },
    async bitget(s) {
      const {
        data: [d],
      } = await bitget.getFuturesCurrentFundingRate({
        symbol: s + "USDT",
        productType: "USDT-FUTURES",
      });
      return {
        rate: d.fundingRate,
        intervalMs: Number(d.fundingRateInterval) * HOUR,
        nextAt: d.nextUpdate ? Number(d.nextUpdate) : undefined,
      };
    },
  };
}

export async function collect(
  options: Options,
  generatedAt: number,
  baseUrl?: string,
): Promise<Snapshot> {
  const { symbols, exchanges } = selection(options.symbols, options.exchanges);
  const feeds = sources(generatedAt, baseUrl);
  const rows = await Promise.all(
    symbols.flatMap((symbol) =>
      exchanges.map(async (exchange): Promise<Row> => {
        try {
          const quote = await feeds[exchange](symbol);
          const data = normalize(quote, generatedAt);
          return {
            symbol,
            exchange,
            status: "ok",
            ...data,
            derived: data.derived || exchange === "coinbase",
          };
        } catch {
          return { symbol, exchange, status: "missing" };
        }
      }),
    ),
  );
  return { generatedAt, rows };
}
export function snapshot(options: Options = {}) {
  return collect(options, Date.now());
}

import {
  HOUR,
  DAY,
  normalize,
  nextBoundary,
  selection,
  type Exchange,
  type Snapshot,
} from "./math.js";

// Synthetic fractional rates and intervals. No clock-dependent randomness.
const samples: Record<Exchange, [string, string, number]> = {
  binance: ["0.0001", "0.000086", 8],
  bybit: ["0.000074", "-0.000039", 8],
  okx: ["-0.000032", "0.000061", 8],
  hyperliquid: ["0.000018", "0.000004", 1],
  bitget: ["0.000069", "0.0001", 8],
  gateio: ["0.000041", "0.000062", 4],
  kucoin: ["-0.000054", "0.000012", 8],
  coinbase: ["0.000126", "0.000183", 24],
  kraken: ["0.000009", "-0.000008", 1],
  htx: ["0.000058", "0.000071", 4],
};
export const demoOrder = Object.keys(samples) as Exchange[];
export function demoSnapshot(
  now = Date.now(),
  symbols?: string[],
  exchanges: string[] = demoOrder,
): Snapshot {
  const filters = selection(symbols, exchanges);
  return {
    generatedAt: now,
    rows: filters.symbols.flatMap((symbol) =>
      filters.exchanges.map((exchange) => {
        const sample = samples[exchange];
        const intervalMs = sample[2] * HOUR;
        return {
          symbol,
          exchange,
          status: "ok" as const,
          ...normalize(
            {
              rate: symbol === "ETH" ? sample[1] : sample[0],
              intervalMs,
              nextAt: nextBoundary(
                now,
                intervalMs,
                intervalMs === DAY ? 8 * HOUR : 0,
              ),
            },
            now,
          ),
        };
      }),
    ),
  };
}

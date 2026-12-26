import Big from "big.js";

export const HOUR = 3600000;
export const DAY = 24 * HOUR;
export const exchanges = {
  gateio: "Gate.io",
  kucoin: "KuCoin",
  coinbase: "Coinbase",
  hyperliquid: "Hyperliquid",
  kraken: "Kraken",
  htx: "HTX",
  binance: "Binance",
  bybit: "Bybit",
  okx: "OKX",
  bitget: "Bitget",
};
export type Exchange = keyof typeof exchanges;
export const venues = Object.keys(exchanges) as Exchange[];
export type Market = { symbol: string; exchange: Exchange };
export type Quote = {
  rate: string | number;
  intervalMs: number;
  nextAt?: number;
};
export type Funding = {
  rate: string;
  apr: string;
  intervalMs: number;
  nextAt: number;
  derived: boolean;
};
export type Row = Market &
  (({ status: "ok" } & Funding) | { status: "missing" });
export interface Snapshot {
  generatedAt: number;
  rows: Row[];
}

export function selection(
  symbols = ["BTC", "ETH"],
  exchanges: string[] = venues,
) {
  const bases = [...new Set(symbols.map((s) => s.trim().toUpperCase()))];
  const ids = [
    ...new Set(
      exchanges.map((s) => s.trim().toLowerCase().replace("gate.io", "gateio")),
    ),
  ];
  if (!bases.length || bases.some((s) => !/^[A-Z0-9]{1,20}$/.test(s)))
    throw Error("Expected comma-separated base symbols");
  if (!ids.length || ids.some((id) => !venues.includes(id as Exchange)))
    throw Error("Unknown exchange");
  return { symbols: bases, exchanges: ids as Exchange[] };
}

function interval(ms: number) {
  if (!Number.isSafeInteger(ms) || ms < 60000 || ms > DAY)
    throw Error("Invalid funding interval");
  return ms;
}
function decimal(rate: Quote["rate"]) {
  if (
    (typeof rate !== "string" && typeof rate !== "number") ||
    String(rate).length > 80 ||
    !/^-?\d+(?:\.\d+)?(?:e[+-]?\d{1,2})?$/i.test(String(rate))
  )
    throw Error("Invalid rate");
  return new Big(rate);
}
export function annualize(rate: Quote["rate"], intervalMs: number) {
  const year = 365 * DAY;
  const amount = decimal(rate);
  return (
    year % interval(intervalMs) === 0
      ? amount.times(year / intervalMs)
      : amount.times(year).div(intervalMs)
  ).toFixed();
}
export function nextBoundary(now: number, intervalMs: number, anchor = 0) {
  return (
    anchor +
    (Math.floor((now - anchor) / interval(intervalMs)) + 1) * intervalMs
  );
}
export function normalize(
  { rate, intervalMs, nextAt }: Quote,
  now: number,
): Funding {
  const apr = annualize(rate, intervalMs);
  if (
    nextAt !== undefined &&
    (!Number.isSafeInteger(nextAt) || nextAt <= 0 || nextAt > 8.64e15 - DAY)
  )
    throw Error("Invalid timestamp");
  return {
    rate: decimal(rate).toFixed(),
    intervalMs,
    apr,
    nextAt: nextAt ?? nextBoundary(now, intervalMs),
    derived: nextAt === undefined,
  };
}
export function schedule(
  { nextAt, intervalMs }: Pick<Funding, "nextAt" | "intervalMs">,
  now: number,
) {
  const times: number[] = [];
  const first = nextAt > now ? nextAt : nextBoundary(now, intervalMs, nextAt);
  for (let t = first; t <= now + DAY; t += interval(intervalMs)) times.push(t);
  return times;
}
export function countdown(nextAt: number, now: number) {
  const seconds = Math.max(0, Math.ceil((nextAt - now) / 1000));
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
export function percent(value: string, places: number) {
  const amount = new Big(value);
  return (amount.gt(0) ? "+" : "") + amount.times(100).toFixed(places) + "%";
}

// Fixed vector marks. No external fonts or image requests.
const marks: Record<string, [string, string, string?]> = {
  binance: [
    "#151719",
    "M12 2l6 6-2.3 2.3L12 6.6l-3.7 3.7L6 8zM2 12l2.4-2.4L6.8 12l-2.4 2.4zm15.2 0 2.4-2.4L22 12l-2.4 2.4zM12 22l6-6-2.3-2.3-3.7 3.7-3.7-3.7L6 16zm-2.5-10L12 9.5l2.5 2.5-2.5 2.5z",
    "#f8bd17",
  ],
  coinbase: ["#1852ff", "M20 10h-5V9h-6v6h6v-1h5a8.3 8.3 0 1 1 0-4"],
  kraken: [
    "#6741eb",
    "M4 13a8 8 0 0 1 16 0v4a1.6 1.6 0 0 1-3.2 0v-3.5a.4.4 0 0 0-.8 0V17a1.5 1.5 0 0 1-3 0v-3.5a1 1 0 0 0-2 0V17a1.5 1.5 0 0 1-3 0v-3.5a.4.4 0 0 0-.8 0V17A1.6 1.6 0 0 1 4 17z",
  ],
  okx: [
    "#111",
    "M4 4h5v5H4zm11 0h5v5h-5zm-5.5 5.5h5v5h-5zM4 15h5v5H4zm11 0h5v5h-5z",
  ],
  bitget: [
    "#00d9df",
    "M4 8h10l-3-3h4l6 6H7zm16 8H10l3 3H9l-6-6h14z",
    "#05242a",
  ],
  gateio: [
    "#225aff",
    "M20 11h-8v3h4.5a5 5 0 1 1-4.5-7V4a8 8 0 1 0 8 8zM15 4h5v5h-5z",
  ],
  kucoin: [
    "#17bc99",
    "M4 5h2.5v5.5L13 4l4 4-1.8 1.8L13 7.6 8.6 12l4.4 4.4 2.2-2.2L17 16l-4 4-6.5-6.5V19H4zm7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0m6 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  ],
  hyperliquid: [
    "#093936",
    "M2.5 12C2.5 4 8 5 10 9s3 3 5-1 6-1 6 4-4 8-6 4-3-5-5-1-7.5 5-7.5-3",
    "#71fada",
  ],
  htx: [
    "#10243e",
    "M12 2c2 6-7 7-6 14 0 2 1 4 5 5-2-4 6-7 1-19m4 8c0 5-6 8-3 11 7-1 7-6 3-11",
    "#5bacff",
  ],
  bybit: [
    "#17181b",
    "M5 7h4a3 3 0 0 1 2 5 3 3 0 0 1-2 5H5zm2 2v2h2a1 1 0 0 0 0-2zm0 4v2h2a1 1 0 0 0 0-2zm5-6h2.4L16 11l1.6-4H20l-3 6v4h-2v-4z",
    "#ffb729",
  ],
  BTC: [
    "#ff9814",
    "M8 5h2V3h1.5v2H13V3h1.5v2.2c4 .6 4.5 5 2 6.3 3.8 1.3 3 7-2 7.2V21H13v-2.2h-1.5V21H10v-2.2H6v-2l1.8-.2V7.2L6 7V5zm3 2.3v3.4h1.5c3.5 0 3.5-3.4 0-3.4zm0 5.5v3.6h2c3.8 0 3.8-3.6 0-3.6z",
  ],
  ETH: ["#657fed", "M12 2 6 12l6 3.4 6-3.4zm0 15-6-3.5 6 8.5 6-8.5z"],
};
const strokes = {
  calendar:
    "M4 5h16v16H4z M8 3v4m8-4v4M4 10h16M8 14h1m3 0h1m3 0h.1M8 17h1m3 0h1",
  moon: "M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10Z",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1",
  filter: "M3 7h5m4 0h9M3 17h9m4 0h5M8 5v4h4V5zm4 10v4h4v-4z",
  down: "m6 9 6 6 6-6",
  sort: "M8 20V4m-4 4 4-4 4 4m4-4v16m-4-4 4 4 4-4",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2",
};
export function icon(name: string) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(ns, "path");
  if (Object.hasOwn(marks, name)) {
    const [bg, d, color] = marks[name];
    svg.style.background = bg;
    svg.classList.add("mark");
    path.setAttribute("d", d);
    path.setAttribute("fill", color ?? "white");
    path.setAttribute("fill-rule", "evenodd");
    if (name === "BTC") path.setAttribute("transform", "rotate(14 12 12)");
  } else if (Object.hasOwn(strokes, name)) {
    path.setAttribute("d", strokes[name as keyof typeof strokes]);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "1.8");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
  }
  svg.append(path);
  return svg;
}

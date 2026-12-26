import Big from "big.js";
import {
  HOUR,
  DAY,
  selection,
  normalize,
  exchanges,
  percent,
  schedule,
  countdown,
  type Exchange,
  type Snapshot,
  type Funding,
} from "./math.js";
import { demoOrder, demoSnapshot } from "./demo.js";
import { icon } from "./icons.js";
import css from "./widget.css";

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = "",
  text = "",
) {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}
function button(label: string, cls: string, click: () => void) {
  const node = el("button", cls);
  node.type = "button";
  node.setAttribute("aria-label", label);
  node.onclick = click;
  return node;
}
const time = (ms: number) => new Date(ms).toISOString().slice(11, 19);
type Display = { id: Exchange; value?: Funding; stale: boolean };

const compare = (a: Display, b: Display) =>
  new Big(a.value!.apr).cmp(b.value!.apr);

class FundingCalendar extends HTMLElement {
  static observedAttributes = [
    "symbols",
    "exchanges",
    "theme",
    "src",
    "refresh-ms",
  ];
  private root = this.attachShadow({ mode: "open" });
  private inline?: Snapshot;
  private data?: Snapshot;
  private ticker?: number;
  private poll?: number;
  private request?: AbortController;
  private active = "";
  private hiddenIds = new Set<Exchange>();
  private sort = 0;
  private failed = false;
  private tick = () => {};
  private get demo() {
    return !this.inline && !this.getAttribute("src");
  }
  set snapshot(data: Snapshot | undefined) {
    this.inline = data;
    this.start();
  }
  get snapshot() {
    return this.inline ?? this.data;
  }
  connectedCallback() {
    if (Object.hasOwn(this, "snapshot")) {
      const data = this.snapshot;
      Reflect.deleteProperty(this, "snapshot");
      this.inline = data;
    }
    this.start();
    this.ticker = window.setInterval(() => this.tick(), 1000);
  }
  disconnectedCallback() {
    clearInterval(this.ticker);
    this.stop();
  }
  attributeChangedCallback(name: string) {
    if (!this.isConnected) return;
    if (name === "theme") this.render();
    else if (name === "symbols" || name === "exchanges") {
      this.hiddenIds.clear();
      this.render();
    } else this.start();
  }
  private stop() {
    this.request?.abort();
    clearTimeout(this.poll);
  }
  private start() {
    if (!this.isConnected) return;
    this.stop();
    this.failed = false;
    this.data = this.inline;
    const src = this.getAttribute("src");
    if (src && !this.inline) void this.load(src);
    this.render();
  }
  private async load(src: string) {
    const controller = (this.request = new AbortController());
    try {
      const url = new URL(src, document.baseURI);
      if (
        !["https:", "http:"].includes(url.protocol) ||
        url.username ||
        url.password
      )
        throw Error();
      const response = await fetch(url, {
        credentials: "omit",
        signal: controller.signal,
        cache: "no-store",
      });
      if (!response.ok) throw Error();
      const data = await response.json();
      if (!Array.isArray(data?.rows) || !Number.isSafeInteger(data.generatedAt))
        throw Error();
      if (controller.signal.aborted) return;
      this.data = data;
      this.failed = false;
    } catch {
      if (controller.signal.aborted) return;
      this.failed = true;
    }
    this.render();
    const ms = Number(this.getAttribute("refresh-ms") ?? 60000);
    if (ms > 0 && Number.isFinite(ms))
      this.poll = window.setTimeout(() => this.load(src), Math.max(1000, ms));
  }
  private render() {
    this.tick = () => {};
    const now = Date.now();
    const style = el("style", "", css);
    const card = el("section", "card");
    this.root.replaceChildren(style, card);
    let filters;
    try {
      filters = selection(
        this.getAttribute("symbols")?.split(","),
        this.getAttribute("exchanges")?.split(",") ?? demoOrder,
      );
    } catch {
      card.append(el("p", "message", "Invalid symbol or exchange selection."));
      return;
    }
    const { symbols, exchanges: ids } = filters;
    if (!symbols.includes(this.active)) this.active = symbols[0];
    const snapshot = this.demo ? demoSnapshot(now, symbols, ids) : this.data;
    const expired = () =>
      !this.demo &&
      (!snapshot ||
        !Number.isSafeInteger(snapshot.generatedAt) ||
        Date.now() - snapshot.generatedAt > 300000);
    const old = expired();
    const clock = this.header(card, snapshot, old);
    this.controls(card, symbols, ids);
    const rows = this.visibleRows(ids, snapshot, now, old);
    const { table, ranked } = this.createTable(rows);
    const { clocks, redrawAt } = this.populate(
      table,
      rows,
      ranked,
      now,
      !!snapshot,
    );
    const grid = el("div", "scroll");
    grid.append(table);
    const footer = el("footer");
    footer.append(
      el("span", "key", "Next settlement"),
      el("span", "key later", "Later settlements"),
    );
    if (rows.some((r) => r.value?.derived || r.stale))
      footer.append(el("span", "", "* Estimated time"));
    footer.append(el("span", "note", "Simple APR · 365 days"));
    card.append(grid, footer);
    this.tick = () => {
      const ts = Date.now();
      if (ts >= redrawAt || old !== expired()) {
        this.render();
        return;
      }
      clock.textContent = time(ts) + " UTC";
      clocks.forEach((update) => update(ts));
    };
    this.tick();
  }

  private header(
    card: HTMLElement,
    snapshot: Snapshot | undefined,
    old: boolean,
  ) {
    const title = el("header");
    const logo = el("span", "logo");
    logo.append(icon("calendar"));
    const status = el(
      "span",
      "status",
      this.demo
        ? "Demo data"
        : this.failed
          ? "Refresh failed"
          : !snapshot
            ? "Loading"
            : old
              ? "Stale data"
              : "Snapshot",
    );
    const clock = el("span", "utc");
    const dark = this.getAttribute("theme") === "dark";
    const toggle = button(dark ? "Light theme" : "Dark theme", "theme", () =>
      this.setAttribute("theme", dark ? "light" : "dark"),
    );
    toggle.append(icon(dark ? "sun" : "moon"));
    title.append(logo, el("h2", "", "Funding calendar"), status, clock, toggle);
    card.append(title);
    return clock;
  }

  private controls(card: HTMLElement, symbols: string[], ids: Exchange[]) {
    const bar = el("nav");
    const tabs = el("div", "tabs");
    for (const symbol of symbols) {
      const tab = button(symbol, "tab", () => {
        this.active = symbol;
        this.render();
      });
      tab.setAttribute("aria-pressed", String(this.active === symbol));
      if (symbol === "BTC" || symbol === "ETH") tab.append(icon(symbol));
      tab.append(symbol);
      tabs.append(tab);
    }
    const filter = el("details");
    const label = el("summary");
    label.append(
      icon("filter"),
      this.hiddenIds.size
        ? `Exchanges (${ids.length - this.hiddenIds.size})`
        : "All exchanges",
      icon("down"),
    );
    const menu = el("div", "menu");
    for (const id of ids) {
      const item = el("label");
      const check = el("input");
      check.type = "checkbox";
      check.checked = !this.hiddenIds.has(id);
      check.onchange = () => {
        if (check.checked) this.hiddenIds.delete(id);
        else if (this.hiddenIds.size < ids.length - 1) this.hiddenIds.add(id);
        this.render();
        const details = this.root.querySelector("details")!;
        details.open = true;
        details.querySelectorAll("input")[ids.indexOf(id)].focus();
      };
      item.append(check, exchanges[id]);
      menu.append(item);
    }
    filter.append(label, menu);
    card.onclick = (e) => {
      if (!filter.contains(e.target as Node)) filter.open = false;
    };
    card.onkeydown = (e) => {
      if (e.key === "Escape") {
        filter.open = false;
        label.focus();
      }
    };
    bar.append(tabs, filter);
    card.append(bar);
  }

  private visibleRows(
    ids: Exchange[],
    snapshot: Snapshot | undefined,
    now: number,
    old: boolean,
  ) {
    const rows: Display[] = ids
      .filter((id) => !this.hiddenIds.has(id))
      .map((id) => {
        const raw = Array.isArray(snapshot?.rows)
          ? snapshot.rows.find(
              (r) => r?.symbol === this.active && r.exchange === id,
            )
          : undefined;
        if (raw?.status === "ok" && Number.isSafeInteger(raw.nextAt)) {
          try {
            const value = normalize(raw, now);
            value.derived = raw.derived === true;
            return {
              id,
              value,
              stale: this.failed || old || value.nextAt <= now,
            };
          } catch {
            /* Treat malformed market data as unavailable. */
          }
        }
        return { id, stale: false };
      });
    return rows;
  }

  private createTable(rows: Display[]) {
    const ranked = rows.filter((r) => r.value && !r.stale).sort(compare);
    if (this.sort)
      rows.sort((a, b) =>
        a.value && b.value
          ? this.sort * compare(a, b)
          : Number(!!b.value) - Number(!!a.value),
      );
    const table = el("table");
    const head = table.createTHead().insertRow();
    for (const name of [
      "Exchange",
      "Funding rate",
      "Interval",
      "Next UTC",
      "Countdown",
      "APR",
      "Next 24h",
    ]) {
      const cell = el("th");
      if (name === "APR") {
        cell.setAttribute(
          "aria-sort",
          this.sort === 1
            ? "ascending"
            : this.sort === -1
              ? "descending"
              : "none",
        );
        const sort = button("Sort by APR", "sort", () => {
          this.sort = this.sort === -1 ? 1 : this.sort === 1 ? 0 : -1;
          this.render();
        });
        sort.append("APR", icon(this.sort ? "down" : "sort"));
        cell.append(sort);
      } else if (name === "Next 24h") {
        cell.className = "axis";
        cell.append(el("strong", "", "Next 24h"));
        const scale = el("div", "scale");
        for (const offset of [0, 6, 12, 18, 24])
          scale.append(el("span", "", offset ? "+" + offset + "h" : "Now"));
        cell.append(scale);
      } else cell.textContent = name;
      head.append(cell);
    }
    return { table, ranked };
  }

  private populate(
    table: HTMLTableElement,
    rows: Display[],
    ranked: Display[],
    now: number,
    loaded: boolean,
  ) {
    const body = table.createTBody();
    const clocks: Array<(ts: number) => void> = [];
    let redrawAt = Infinity;
    for (const row of rows) {
      const tr = body.insertRow();
      const venue = el("th", "venue");
      venue.scope = "row";
      const name = el("div", "name");
      name.append(icon(row.id), exchanges[row.id]);
      venue.append(name);
      tr.append(venue);
      const d = row.value;
      if (!d) {
        const missing = tr.insertCell();
        missing.colSpan = 6;
        missing.textContent =
          loaded || this.failed ? "Unavailable" : "Loading…";
        missing.className = "missing";
        continue;
      }
      if (row.stale) {
        tr.className = "stale";
        name.append(el("small", "", "Stale"));
      }
      const times = schedule(d, now);
      const next = times[0] ?? d.nextAt;
      redrawAt = Math.min(redrawAt, next);
      tr.insertCell().textContent = percent(d.rate, 4);
      tr.insertCell().textContent = d.intervalMs / HOUR + "h";
      const settlement = tr.insertCell();
      settlement.textContent =
        time(next).slice(0, 5) + (d.derived || row.stale ? "*" : "");
      settlement.title = new Date(next).toUTCString();
      const counter = el("span", "counter");
      counter.append(icon("clock"));
      const remaining = el("span");
      counter.append(remaining);
      tr.insertCell().append(counter);
      const apr = tr.insertCell();
      const tag = el("span", "apr", percent(d.apr, 2));
      if (
        !row.stale &&
        ranked.length > 1 &&
        compare(ranked[0], ranked.at(-1)!) !== 0
      ) {
        const high = compare(row, ranked.at(-1)!) === 0;
        if (high || compare(row, ranked[0]) === 0) {
          tag.classList.add(high ? "high" : "low");
          tag.append(high ? " ↑" : " ↓");
          tag.title = high ? "Highest APR" : "Lowest APR";
        }
      }
      apr.append(tag);
      const track = el("div", "track");
      tr.insertCell().append(track);
      const dots = times.map((at, i) => {
        const dot = el("span", i ? "dot" : "dot next");
        dot.title = new Date(at).toUTCString();
        track.append(dot);
        return dot;
      });
      track.setAttribute(
        "aria-label",
        times.map((t) => time(t).slice(0, 5)).join(", ") + " UTC",
      );
      clocks.push((ts) => {
        remaining.textContent = countdown(next, ts);
        dots.forEach((dot, i) => {
          dot.style.left = ((times[i] - ts) * 100) / DAY + "%";
        });
      });
    }
    return { clocks, redrawAt };
  }
}
if (!customElements.get("perp-funding-calendar"))
  customElements.define("perp-funding-calendar", FundingCalendar);

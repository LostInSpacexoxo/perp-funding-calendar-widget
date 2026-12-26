import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Script } from "node:vm";
import { JSDOM } from "jsdom";
import { demoSnapshot } from "../dist/demo.js";

const bundle = await readFile(
  new URL("../dist/widget.js", import.meta.url),
  "utf8",
);
const now = Date.parse("2026-01-02T00:30:00Z");
function setup(t) {
  const dom = new JSDOM("<perp-funding-calendar></perp-funding-calendar>", {
    runScripts: "outside-only",
    url: "https://example.test",
  });
  const { window } = dom;
  t.after(() => window.close());
  let tick;
  let clock = now;
  window.Date.now = () => clock;
  window.setInterval = (callback, ms) => {
    assert.equal(ms, 1000);
    tick = callback;
    return 1;
  };
  window.clearInterval = () => {
    tick = undefined;
  };
  const widget = window.document.querySelector("perp-funding-calendar");
  new Script(bundle).runInContext(dom.getInternalVMContext());
  return {
    widget,
    window,
    root: widget.shadowRoot,
    advance(ms) {
      clock += ms;
      tick?.();
    },
    running: () => !!tick,
  };
}
test("standalone bundle, venue filter, symbol tabs, APR sort and theme", (t) => {
  assert.doesNotMatch(
    bundle,
    /innerHTML|outerHTML|insertAdjacentHTML|document\.write|apiSecret|apiKey/,
  );
  const { widget, root } = setup(t);
  assert.equal(root.querySelectorAll("tbody tr").length, 10);
  assert.equal(root.querySelectorAll(".next").length, 10);
  assert.equal(root.querySelector(".high").textContent, "+15.77% ↑");
  assert.equal(root.querySelector(".low").textContent, "-5.91% ↓");
  root.querySelector(".sort").click();
  assert.match(root.querySelector("tbody tr").textContent, /Hyperliquid/);
  root.querySelectorAll(".tab")[1].click();
  assert.equal(root.querySelector(".low").textContent, "-7.01% ↓");
  root.querySelector(".theme").click();
  assert.equal(widget.getAttribute("theme"), "dark");
  root.querySelector("input").click();
  assert.equal(root.querySelectorAll("tbody tr").length, 9);
});
test("unsafe or missing inline values never become markup", (t) => {
  const { widget, root, advance } = setup(t);
  const payload = '<img src=x onerror="alert(1)">';
  widget.setAttribute("symbols", payload);
  assert.equal(root.querySelector("img"), null);
  widget.setAttribute("symbols", "BTC");
  widget.setAttribute("exchanges", "binance,okx,bybit");
  const data = demoSnapshot(now, ["BTC"], ["binance", "okx"]);
  data.rows[0].rate = payload;
  data.rows[1].apr = payload;
  widget.snapshot = data;
  assert.equal(root.querySelectorAll(".missing").length, 2);
  assert.equal(root.querySelector(".apr").textContent, "-3.50%");
  assert.ok(!root.textContent.includes(payload));
  advance(301000);
  assert.equal(root.querySelectorAll(".stale").length, 1);
});
test("URL refresh runs independently from one-second ticks and stale settlement rollover", async (t) => {
  const { window, widget, advance, root, running } = setup(t);
  let polls = 0,
    refresh;
  window.fetch = async (url, init) => {
    polls++;
    assert.equal(url.pathname, "/snapshot.json");
    assert.equal(init.credentials, "omit");
    return { ok: polls === 1, json: async () => demoSnapshot(now) };
  };
  window.setTimeout = (fn, ms) => {
    assert.equal(ms, 90000);
    refresh = fn;
    return 2;
  };
  widget.setAttribute("exchanges", "hyperliquid");
  widget.setAttribute("refresh-ms", "90000");
  widget.setAttribute("src", "/snapshot.json");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(root.querySelector(".counter").textContent, "00:30:00");
  advance(1000);
  assert.equal(root.querySelector(".counter").textContent, "00:29:59");
  assert.equal(root.querySelectorAll(".dot").length, 24);
  assert.equal(polls, 1);
  await refresh();
  assert.equal(polls, 2);
  assert.ok(root.querySelector(".stale"));
  advance(1799000);
  assert.equal(root.querySelector(".counter").textContent, "01:00:00");
  widget.remove();
  assert.equal(running(), false);
});

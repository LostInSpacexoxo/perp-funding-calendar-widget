import { randomBytes } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { RestClient as Gate } from "gateio-api";
import { FuturesClient as KuCoin } from "kucoin-api";
import { CBExchangeClient as Coinbase } from "coinbase-api";
import { RestClient as Hyperliquid } from "@siebly/hyperliquid-api";
import { DerivativesClient as Kraken } from "@siebly/kraken-api";
import { FuturesClient as HTX } from "@siebly/htx-api";
import { USDMClient as Binance } from "binance";
import { RestClientV5 as Bybit } from "bybit-api";
import { RestClient as OKX } from "okx-api";
import { RestClientV2 as Bitget } from "bitget-api";
import { loopback } from "./loopback.mjs";

test("SDK signing preserves default attribution on loopback", async (t) => {
  let request;
  const baseUrl = await loopback(t, (_path, h, body, q) => {
    request = { h, body, q };
    return {
      code: "0",
      msg: "",
      data: [],
      result: "success",
      status: "ok",
      response: { type: "default" },
    };
  });
  const random = () => randomBytes(32).toString("base64");
  const apiKey = random(),
    apiSecret = random(),
    apiPass = random();
  const options = { baseUrl, apiKey, apiSecret };
  const pass = { ...options, apiPassphrase: apiPass };
  async function check(name, run, verify) {
    await t.test(name, async () => {
      request = undefined;
      // Clients have different response envelopes. Only inspect the outgoing request.
      try {
        await run();
      } catch (error) {
        if (!request)
          throw new Error(name + " did not reach loopback: " + error.name);
      }
      assert.ok(request);
      verify(request);
    });
  }
  await check(
    "Gate.io",
    () => new Gate(options).getSpotAccounts(),
    ({ h }) => {
      assert.ok(h.sign);
      assert.equal(h["x-gate-channel-id"], "gateapinode");
    },
  );
  await check(
    "KuCoin",
    () => new KuCoin(pass).getBalance(),
    ({ h }) => {
      assert.ok(h["kc-api-sign"] && h["kc-api-partner-sign"]);
      assert.equal(h["kc-api-partner"], "NODESDKFUTURES");
    },
  );
  await check(
    "Coinbase",
    () => new Coinbase(pass).getAccounts(),
    ({ h }) => {
      assert.ok(h["cb-access-sign"]);
      assert.match(h["user-agent"], /^cbnode\//);
    },
  );
  await check(
    "Kraken",
    () => new Kraken(options).getOrderStatus({ orderIds: [] }),
    ({ h, body, q }) => {
      assert.ok(h.authent);
      assert.equal(
        new URLSearchParams(body).get("broker") ?? q.get("broker"),
        "AA56 N84G TOOP ELJQ",
      );
    },
  );
  await check(
    "HTX",
    () =>
      new HTX(options).getLinearSwapIsolatedAccountInfo({
        contract_code: "BTC-USDT",
      }),
    ({ q, body }) => {
      assert.ok(q.get("Signature"));
      assert.equal(JSON.parse(body).channel_code, "AA8568bd0c");
    },
  );
  await check(
    "Binance",
    () => {
      const client = new Binance({
        baseUrl,
        api_key: apiKey,
        api_secret: apiSecret,
        disableTimeSync: true,
      });
      return client.getOrder({
        symbol: "BTCUSDT",
        origClientOrderId: client.generateNewOrderId(),
      });
    },
    ({ q }) => {
      assert.ok(q.get("signature"));
      assert.match(q.get("origClientOrderId"), /^x-AmC1cKnh/);
    },
  );
  await check(
    "Bybit",
    () =>
      new Bybit({ baseUrl, key: apiKey, secret: apiSecret }).getAccountInfo(),
    ({ h }) => {
      assert.ok(h["x-bapi-sign"]);
      assert.equal(h["x-referer"], "bybitapinode");
    },
  );
  await check(
    "OKX",
    () => new OKX({ ...options, apiPass }).positionBuilder({}),
    ({ h, body }) => {
      assert.ok(h["ok-access-sign"]);
      assert.equal(JSON.parse(body).tag, "159881cb7207BCDE");
    },
  );
  await check(
    "Bitget",
    () => new Bitget({ ...options, apiPass }).getSpotAccount(),
    ({ h }) => {
      assert.ok(h["access-sign"]);
      assert.equal(h["x-channel-api-code"], "hbnni");
    },
  );
  await check(
    "Hyperliquid",
    () => {
      const client = new Hyperliquid({
        baseUrl,
        privateKey: "0x" + randomBytes(32).toString("hex"),
      });
      const { builder } = client.actionBuilder.partnerConfiguration();
      assert.equal(builder.f, 100);
      assert.equal(builder.b, "0x72f1ad41b790228c4bc4c08eb1e007bf6e4448c2");
      return client.setReferrer();
    },
    ({ body }) => {
      const { action, signature } = JSON.parse(body);
      assert.ok(signature.r && signature.s);
      assert.deepEqual(action, { type: "setReferrer", code: "SIEBLY" });
    },
  );
});

import http from "node:http";
import { once } from "node:events";
import { Socket } from "node:net";
import assert from "node:assert/strict";

export async function loopback(t, respond) {
  const connect = Socket.prototype.connect;
  t.mock.method(Socket.prototype, "connect", function (...args) {
    const options = Array.isArray(args[0]) ? args[0][0] : args[0];
    assert.equal(
      options.host,
      "127.0.0.1",
      "Only loopback connections allowed",
    );
    return connect.apply(this, args);
  });
  const server = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const url = new URL(req.url, "http://127.0.0.1");
    const result = respond(url.pathname, req.headers, body, url.searchParams);
    res.writeHead(result === undefined ? 404 : 200, {
      "content-type": "application/json",
    });
    res.end(JSON.stringify(result ?? {}));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  return "http://127.0.0.1:" + server.address().port;
}

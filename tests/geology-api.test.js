import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import api from "../server/app.js";

const source = await readFile(
  new URL("./fixtures/geology-legend-daman.html", import.meta.url),
  "utf8",
);
const endpoint =
  "https://atlas.example/api/geology/legend?west=121&south=24&east=121.1&north=24.1";

test("shared geology endpoint validates bounds before touching transport or database", async () => {
  let calls = 0;
  const response = await api.fetch(
    new Request(endpoint.replace("west=121", "west=bad")),
    {
      PUBLIC_FETCH: async () => {
        calls++;
        throw new Error("invalid input must not fetch");
      },
      DB: {
        prepare() {
          throw new Error("read-only legend must not touch DB");
        },
      },
    },
  );
  assert.equal(response.status, 400);
  assert.equal(calls, 0);
});

test("shared geology endpoint passes the fixed official request through injected safe transport", async () => {
  const calls = [];
  const response = await api.fetch(new Request(endpoint), {
    PUBLIC_FETCH: async (url, options) => {
      calls.push({ url, options });
      return new Response(source, {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    },
  });
  assert.equal(response.status, 200, await response.clone().text());
  const result = await response.json();
  assert.ok(result.items.length > 0);
  assert.equal(result.scale, "1:50,000");
  assert.equal(new URL(calls[0].url).hostname, "geomap.gsmma.gov.tw");
  assert.equal(calls[0].options.redirect, "manual");
  assert.equal(calls.length, 1);
  assert.ok(!JSON.stringify(result).includes("<table"));
});

test("shared geology endpoint exposes a controlled upstream failure", async () => {
  const response = await api.fetch(new Request(endpoint), {
    PUBLIC_FETCH: async () => new Response("unavailable", { status: 503 }),
  });
  assert.equal(response.status, 502);
  assert.equal(typeof (await response.json()).error, "string");
});

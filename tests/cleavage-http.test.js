import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { createExpressApp } from "../server/express-app.js";
import api from "../server/app.js";
const fixture = await readFile(new URL("./fixtures/geology-cleavage-official.json", import.meta.url), "utf8");
const noteVariants = await readFile(new URL("./fixtures/geology-cleavage-note-variants.json", import.meta.url), "utf8");
const query = "?west=121.3&south=24&east=121.5&north=24.2";

for (const runtime of ["Node HTTP", "Worker Fetch"]) test(`${runtime} exposes the shared cleavage route with policy, controlled errors and zero database operations`, async t => {
  let calls = 0, queries = 0, fail = false;
  const env = { ALLOWED_ORIGINS: "https://viewer.example", DB: { prepare() { queries++; throw Error("DB should not be used"); } }, PUBLIC_FETCH: async url => {
    calls++; assert.equal(new URL(url).hostname, "www.geologycloud.tw");
    return new Response(fail ? "{}" : new URL(url).searchParams.get("bbox") === "121,24,122,25" ? noteVariants : fixture, { headers: { "content-type": "application/json" } });
  } };
  let request;
  if (runtime === "Node HTTP") {
    const server = http.createServer(createExpressApp({ env, publicUrl: "https://atlas.example" }));
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    request = (path, options) => fetch(`http://127.0.0.1:${server.address().port}${path}`, options);
  } else request = (path, options) => api.fetch(new Request("https://atlas.example" + path, options), env);
  const result = await request("/api/geology/cleavage" + query);
  assert.equal(result.status, 200);
  assert.equal((await result.json()).features.length, 2);
  assert.match(result.headers.get("cache-control"), /no-store/);
  const bad = await request("/api/geology/cleavage?west=0");
  assert.equal(bad.status, 400);
  assert.equal(calls, 1);
  const forbidden = await request("/api/geology/cleavage" + query, { headers: { Origin: "https://evil.example" } });
  assert.equal(forbidden.status, 403);
  assert.equal(calls, 1);
  assert.equal((await request("/api/geology/cleavage" + query, { method: "OPTIONS", headers: { Origin: "https://viewer.example" } })).status, 204);
  assert.equal((await request("/api/geology/cleavage" + query, { method: "HEAD" })).status, 404);
  assert.equal(calls, 1);
  fail = true;
  const failed = await request("/api/geology/cleavage" + query);
  assert.equal(failed.status, 502);
  assert.match((await failed.json()).error, /劈理/);
  fail = false;
  const wide = await request("/api/geology/cleavage?west=121&south=24&east=122&north=25");
  assert.equal(wide.status, 200);
  assert.equal((await wide.json()).features.length, 5);
  assert.equal(queries, 0);
});

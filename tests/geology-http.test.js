import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { createExpressApp } from "../server/express-app.js";
import api from "../server/app.js";
const wide = await readFile(new URL("./fixtures/geology-legend-wide.html", import.meta.url), "utf8");
const query = "?west=121.0027313232422&south=23.968685633423245&east=121.60560607910156&north=24.385876557299113";

for (const runtime of ["Node HTTP", "Worker Fetch"]) test(`${runtime} serves the real multiline and multiple-age legend without database access`, async t => {
  let calls = 0;
  const env = { DB: { prepare() { throw Error("Legend must not query DB"); } }, PUBLIC_FETCH: async (url, options) => {
    calls++;
    const upstream = new URL(url);
    assert.equal(upstream.hostname, "geomap.gsmma.gov.tw");
    assert.equal(upstream.searchParams.get("SCALE"), "0050k");
    assert.equal(options.redirect, "manual");
    return new Response(wide, { headers: { "content-type": "text/html; charset=UTF-8" } });
  } };
  let request;
  if (runtime === "Node HTTP") {
    const server = http.createServer(createExpressApp({ env, publicUrl: "https://atlas.example" }));
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    request = () => fetch(`http://127.0.0.1:${server.address().port}/api/geology/legend${query}`);
  } else request = () => api.fetch(new Request(`https://atlas.example/api/geology/legend${query}`), env);
  const response = await request();
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.items.length, 49);
  assert.deepEqual(result.items.filter(item => item.code === "6060").map(item => item.age), ["全新世", "更新世"]);
  assert.equal(calls, 1);
});

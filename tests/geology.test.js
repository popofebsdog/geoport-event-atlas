import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { geologyLegend, GeologyError } from "../server/geology.js";
import { InputError } from "../server/validation.js";
const actual = await readFile(
  new URL("./fixtures/geology-legend-daman.html", import.meta.url),
  "utf8",
);
const empty = await readFile(
  new URL("./fixtures/geology-legend-empty.html", import.meta.url),
  "utf8",
);
const bounds = () =>
  new URLSearchParams({
    west: "121.39",
    south: "24.66",
    east: "121.43",
    north: "24.69",
  });
const response = (html = actual, init = {}) =>
  new Response(html, {
    headers: { "content-type": "text/html; charset=UTF-8" },
    ...init,
  });

test("official fixture yields only 50k units and a fixed source, never the 250k table", async () => {
  const result = await geologyLegend(bounds(), async (url, options) => {
    const query = new URL(url);
    assert.equal(query.origin, "https://geomap.gsmma.gov.tw");
    assert.equal(query.pathname, "/gwh/gsb97-1/legend_new/legend_get_pg.cfm");
    assert.equal(query.searchParams.get("SCALE"), "0050k");
    assert.equal(options.redirect, "manual");
    assert.ok(Math.abs(Number(query.searchParams.get("minx")) - 289464) <= 2);
    assert.ok(Math.abs(Number(query.searchParams.get("miny")) - 2728175) <= 2);
    assert.ok(Math.abs(Number(query.searchParams.get("maxx")) - 293524) <= 2);
    assert.ok(Math.abs(Number(query.searchParams.get("maxy")) - 2731511) <= 2);
    return response();
  });
  assert.deepEqual(
    result.items.map(({ name, code, age }) => ({ name, code, age })),
    [
      { name: "木山層", code: "1180", age: "漸新世至中新世" },
      { name: "巴陵層", code: "1170", age: "漸新世" },
    ],
  );
  assert.equal(result.scale, "1:50,000");
  assert.equal(
    result.items[0].imageUrl,
    "https://geomap.gsmma.gov.tw/gwh/gsb97-1/legend_new/legend_cache/ALL%E5%9C%B0%E5%B1%A4/1180.png",
  );
  assert.ok(!JSON.stringify(result).includes("1490"));
});

test("empty official 50k coverage returns an empty legend rather than 250k substitutes", async () => {
  assert.deepEqual(
    (await geologyLegend(bounds(), async () => response(empty))).items,
    [],
  );
});

test("rejects invalid/ambiguous bounds or extra source parameters before transport", async () => {
  let called = 0;
  const transport = async () => {
    called++;
    return response();
  };
  for (const query of [
    "west=&south=24&east=122&north=25",
    "west=NaN&south=24&east=122&north=25",
    "west=122&south=24&east=121&north=25",
    "west=121&south=25&east=122&north=24",
    "west=181&south=24&east=182&north=25",
    "west=121&west=120&south=24&east=122&north=25",
    "west=121&south=24&east=122&north=25&url=https://example.com",
  ])
    await assert.rejects(
      geologyLegend(new URLSearchParams(query), transport),
      InputError,
    );
  assert.equal(called, 0);
});

test("outside official Taiwan extent does not request unrelated global areas", async () => {
  assert.deepEqual(
    (
      await geologyLegend(
        new URLSearchParams({
          west: "-100",
          south: "30",
          east: "-99",
          north: "31",
        }),
        async () => {
          throw Error("unexpected request");
        },
      )
    ).items,
    [],
  );
});

test("rejects redirects, failed upstream and non-HTML with controlled errors", async () => {
  for (const upstream of [
    new Response(null, {
      status: 302,
      headers: { location: "http://localhost/" },
    }),
    response("", { status: 500 }),
    new Response("{}", { headers: { "content-type": "application/json" } }),
  ])
    await assert.rejects(
      geologyLegend(bounds(), async () => upstream),
      GeologyError,
    );
});

test("does not trust arbitrary swatch URLs and never returns executable markup", async () => {
  const html = actual.replaceAll(
    "https://geomap.gsmma.gov.tw/gwh/gsb97-1/legend_new/legend_cache/ALL地層/",
    "https://attacker.example/",
  );
  const result = await geologyLegend(bounds(), async () => response(html));
  assert.equal(result.items.length, 2);
  assert.ok(
    result.items.every((item) =>
      item.imageUrl.startsWith("https://geomap.gsmma.gov.tw/"),
    ),
  );
  await assert.rejects(
    geologyLegend(bounds(), async () =>
      response(actual.replace("木山層", "<script>alert(1)</script>木山層")),
    ),
    GeologyError,
  );
});

test("rejects missing 50k table, DTD and oversized streamed responses", async () => {
  for (const html of [
    "<table><tr><td>unknown</td></tr></table>",
    '<!DOCTYPE x [<!ENTITY a SYSTEM "file:///etc/passwd">]>' + actual,
    "x".repeat(512 * 1024 + 1),
  ])
    await assert.rejects(
      geologyLegend(bounds(), async () => response(html)),
      GeologyError,
    );
});

test("total deadline also bounds a stalled response body", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let cancelled = false;
  const pending = geologyLegend(
    bounds(),
    async () =>
      new Response(
        new ReadableStream({
          cancel() {
            cancelled = true;
          },
        }),
        { headers: { "content-type": "text/html" } },
      ),
  );
  await Promise.resolve();
  await Promise.resolve();
  t.mock.timers.tick(10_001);
  await assert.rejects(
    pending,
    (error) => error instanceof GeologyError && error.status === 504,
  );
  assert.equal(cancelled, true);
});

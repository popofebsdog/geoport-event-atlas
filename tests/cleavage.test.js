import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { cleavageFeatures } from "../server/cleavage.js";
import { GeologyError } from "../server/geology.js";
import { InputError } from "../server/validation.js";

// Two unchanged records from the official 121.3,24,121.5,24.2 response, 2026-12-04.
const fixture = JSON.parse(await readFile(new URL("./fixtures/geology-cleavage-official.json", import.meta.url), "utf8"));
const noteVariants = JSON.parse(await readFile(new URL("./fixtures/geology-cleavage-note-variants.json", import.meta.url), "utf8"));
const bounds = () => new URLSearchParams({ west: "121.3", south: "24", east: "121.5", north: "24.2" });
const response = (value = fixture, init = {}) => new Response(JSON.stringify(value), { headers: { "content-type": "application/json; charset=utf-8" }, ...init });

test("cleavage uses only the fixed official endpoint and retains verified D303 point values", async () => {
  const result = await cleavageFeatures(bounds(), async (url, options) => {
    const upstream = new URL(url);
    assert.equal(upstream.origin + upstream.pathname, "https://www.geologycloud.tw/api/v1/zh-tw/Discontinuity");
    assert.equal(upstream.searchParams.get("bbox"), "121.3,24,121.5,24.2");
    assert.equal(upstream.searchParams.get("t"), ".json");
    assert.equal(upstream.searchParams.size, 2);
    assert.equal(options.redirect, "manual");
    assert.ok(options.signal instanceof AbortSignal);
    return response();
  });
  assert.equal(result.type, "FeatureCollection");
  assert.equal(result.features.length, 2);
  assert.deepEqual(result.features[0].geometry, fixture.features[0].geometry);
  assert.deepEqual(result.features[0].properties, { code: "D303", name: "劈理（葉理）位態", direction: 110, angle: 44 });
  assert.equal(result.features[0].id, "D303:121.304089795246,24.1776492684361:110:44");
  assert.equal(result.sourceUrl, "https://www.geologycloud.tw/api/v1/zh-tw/Discontinuity");
  assert.equal(result.scale, "官方未提供比例尺");
  assert.match(result.directionNote, /未推定/);
  assert.ok(!JSON.stringify(result).includes("@context"));
});

test("only D303 is returned, repeated source points deduplicate, and empty official coverage retains provenance", async () => {
  const other = structuredClone(fixture.features[0]);
  other.properties.Code = "D203";
  const mixed = { ...fixture, features: [...fixture.features, other, fixture.features[0]] };
  assert.equal((await cleavageFeatures(bounds(), async () => response(mixed))).features.length, 2);
  const empty = await cleavageFeatures(bounds(), async () => response({ type: "FeatureCollection", features: [] }));
  assert.deepEqual(empty.features, []);
  assert.match(empty.sourceLabel, /劈理/);
  assert.match(empty.coverageNote, /不代表/);
});

test("official Direct=360 remains the original valid full-circle angle", async () => {
  // Record 200 from the same official response; 360 must not invalidate all 438 points.
  const item = { type: "Feature", geometry: { type: "Point", coordinates: [121.448307413895, 24.1292288700698] },
    properties: { Code: "D303", Direct: 360, Angle: 45, Note: "劈理（葉理）位態" } };
  const result = await cleavageFeatures(bounds(), async () => response({ type: "FeatureCollection", features: [item] }));
  assert.equal(result.features[0].properties.direction, 360);
});

test("a natural viewport accepts the official half-width parenthesis spelling of the same cleavage name", async () => {
  const query = new URLSearchParams({ west: "121.2454605102539", south: "23.998171676775844", east: "121.55445098876955", north: "24.20187936928663" });
  const item = { type: "Feature", geometry: { type: "Point", coordinates: [121.245984895633, 24.1968193783063] },
    properties: { Code: "D303", Direct: 125, Angle: 56, Note: "劈理(葉理)位態" } };
  const result = await cleavageFeatures(query, async () => response({ type: "FeatureCollection", features: [item] }));
  assert.deepEqual(result.features[0].properties, { code: "D303", name: "劈理（葉理）位態", direction: 125, angle: 56 });
});

test("official Code D303 identifies cleavage across all five verified descriptive Note variants", async () => {
  const result = await cleavageFeatures(new URLSearchParams({ west: "121", south: "24", east: "122", north: "25" }), async () => response(noteVariants));
  assert.equal(new Set(noteVariants.features.map(f => f.properties.Note)).size, 5);
  assert.equal(result.features.length, 5);
  for (let i = 0; i < 5; i++) {
    assert.deepEqual(result.features[i].geometry, noteVariants.features[i].geometry);
    assert.equal(result.features[i].properties.code, "D303");
    assert.equal(result.features[i].properties.name, "劈理（葉理）位態");
    assert.equal(result.features[i].properties.direction, noteVariants.features[i].properties.Direct);
    assert.equal(result.features[i].properties.angle, noteVariants.features[i].properties.Angle);
  }
});

test("untrusted, absent or nontext Note never controls classification or becomes output markup", async () => {
  for (const note of ["<img src=x onerror=alert(1)>", null, 17, { html: "<script>evil</script>" }, ["unverified"]]) {
    const feature = structuredClone(fixture.features[0]);
    feature.properties.Note = note;
    const result = await cleavageFeatures(bounds(), async () => response({ type: "FeatureCollection", features: [feature] }));
    assert.equal(result.features.length, 1);
    assert.deepEqual(result.features[0].properties, { code: "D303", name: "劈理（葉理）位態", direction: 110, angle: 44 });
    assert.doesNotMatch(JSON.stringify(result), /<img|<script|onerror|unverified/);
    delete feature.properties.Note;
    assert.equal((await cleavageFeatures(bounds(), async () => response({ type: "FeatureCollection", features: [feature] }))).features.length, 1);
  }
});

test("cleavage rejects missing, duplicate, nondecimal, reversed, global and oversized bounds before any fetch", async () => {
  let calls = 0;
  const transport = async () => { calls++; return response(); };
  for (const query of [
    "west=121&south=24&east=122", "west=&south=24&east=122&north=25",
    "west=0x79&south=24&east=122&north=25", "west=NaN&south=24&east=122&north=25",
    "west=121&west=121&south=24&east=122&north=25", "west=122&south=24&east=121&north=25",
    "west=121&south=25&east=122&north=24", "west=180&south=24&east=181&north=25",
    "west=121&south=-91&east=122&north=-90", "west=120&south=24&east=122&north=25",
    "west=121&south=23&east=122&north=25", "west=121&south=24&east=122&north=25&url=https://evil.example/",
  ]) await assert.rejects(cleavageFeatures(new URLSearchParams(query), transport), InputError, query);
  assert.equal(calls, 0);
});

test("cleavage rejects invalid GeoJSON, unverified codes, coordinate/angle corruption and oversized feature arrays", async () => {
  const invalid = [null, { type: "FeatureCollection", features: {} }, { type: "Point", features: [] }, { type: "FeatureCollection", features: Array(4097).fill(fixture.features[0]) }];
  for (const mutate of [
    f => { f.type = "Unknown"; }, f => { delete f.properties; }, f => { f.properties.Code = null; }, f => { f.properties.Code = ["D303"]; },
    f => { f.geometry.type = "LineString"; }, f => { f.geometry.coordinates = [181, 24]; },
    f => { f.geometry.coordinates = [121, "24"]; }, f => { f.geometry.coordinates.push(5); },
    f => { f.properties.Direct = "110"; }, f => { f.properties.Direct = -1; }, f => { f.properties.Direct = 360.1; },
    f => { f.properties.Angle = 91; }, f => { f.properties.Angle = null; },
  ]) {
    const item = structuredClone(fixture.features[0]); mutate(item);
    invalid.push({ type: "FeatureCollection", features: [item] });
  }
  for (const payload of invalid) await assert.rejects(cleavageFeatures(bounds(), async () => response(payload)), GeologyError);
  await assert.rejects(cleavageFeatures(bounds(), async () => new Response("{", { headers: { "content-type": "application/json" } })), GeologyError);
});

test("cleavage discards valid official points outside the requested bounds without widening the query", async () => {
  const outside = structuredClone(fixture.features[0]);
  outside.geometry.coordinates = [120, 24];
  const result = await cleavageFeatures(bounds(), async () => response({ type: "FeatureCollection", features: [outside] }));
  assert.deepEqual(result.features, []);
});

test("cleavage rejects redirects, non-JSON, advertised and streamed payload over 1MiB with bounded public errors", async () => {
  let cancelled = false;
  for (const upstream of [
    new Response(null, { status: 302, headers: { location: "http://localhost" } }),
    response({}, { status: 500 }), new Response("<html/>", { headers: { "content-type": "text/html" } }),
    response({}, { headers: { "content-type": "application/json", "content-length": String(1048577) } }),
    new Response(new ReadableStream({ start(c) { c.enqueue(new Uint8Array(1048577)); }, cancel() { cancelled = true; } }), { headers: { "content-type": "application/json", "content-length": "1" } }),
  ]) await assert.rejects(cleavageFeatures(bounds(), async () => upstream), e => e instanceof GeologyError && e.status === 502);
  assert.equal(cancelled, true);
  await assert.rejects(cleavageFeatures(bounds(), async () => { throw Error("PRIVATE_UPSTREAM_TOKEN"); }), e => e instanceof GeologyError && !e.message.includes("PRIVATE_UPSTREAM_TOKEN"));
});

test("cleavage total deadline includes preheader wait and stalled streamed body", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let signal, cancelled = false;
  const pending = cleavageFeatures(bounds(), async (_, options) => { signal = options.signal; return new Promise(() => {}); });
  t.mock.timers.tick(10001);
  await assert.rejects(pending, e => e instanceof GeologyError && e.status === 504);
  assert.equal(signal.aborted, true);
  const body = cleavageFeatures(bounds(), async () => new Response(new ReadableStream({ cancel() { cancelled = true; } }), { headers: { "content-type": "application/json" } }));
  await Promise.resolve(); await Promise.resolve();
  t.mock.timers.tick(10001);
  await assert.rejects(body, e => e instanceof GeologyError && e.status === 504);
  assert.equal(cancelled, true);
});

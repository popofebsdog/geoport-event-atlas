import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openDatabase } from "../server/database.js";
import { validateEvent } from "../server/validation.js";
import { validatePhotos } from "../server/photos.js";
import { inspectMedia, pdfResponse } from "../server/remote-media.js";
import * as records from "../shared/records.js";
import * as annotations from "../shared/annotations.js";
import { readKml, writeKml } from "../shared/kml.js";

const event = {
  title: "紀錄",
  description: "",
  occurred_at: "2026-12-03T00:00:00Z",
};
const point = {
  name: "測點",
  description: "",
  geometry: { type: "Point", coordinates: [121, 24] },
};
const gif =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==";

test("0006 upgrades old rows without changing any original field, photo byte or geometry", async () => {
  const directory = await mkdtemp(join(tmpdir(), "atlas-upgrade-")),
    filename = join(directory, "old.sqlite");
  let current;
  try {
    const old = new DatabaseSync(filename);
    old.exec(
      "PRAGMA foreign_keys=ON; CREATE TABLE atlas_migrations(name TEXT PRIMARY KEY)",
    );
    const names = (await readdir(new URL("../migrations/", import.meta.url)))
      .filter((name) => /^000[1-5]_/.test(name))
      .sort();
    for (const name of names) {
      old.exec(
        await readFile(
          new URL("../migrations/" + name, import.meta.url),
          "utf8",
        ),
      );
      old.prepare("INSERT INTO atlas_migrations VALUES (?)").run(name);
    }
    old
      .prepare(
        "INSERT INTO projects(id,name,lat,lng,created_at) VALUES (?,?,?,?,?)",
      )
      .run("p", "舊專案", 24, 121, "2025-01-01T00:00:00Z");
    old
      .prepare(
        "INSERT INTO events(id,project_id,title,description,occurred_at,url,created_at,category,source,lat,lng) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
      )
      .run(
        "e",
        "p",
        "舊現調",
        "原始內容",
        "2025-01-01T02:03:04Z",
        "https://example.com",
        "2025-01-02T00:00:00Z",
        "survey",
        "調查來源",
        24.1,
        121.1,
      );
    old
      .prepare("INSERT INTO photos VALUES (?,?,?,?)")
      .run(
        "photo",
        "e",
        "image/png",
        new Uint8Array([137, 80, 78, 71, 0, 255]),
      );
    old
      .prepare("INSERT INTO project_features VALUES (?,?,?,?,?,?)")
      .run(
        "f",
        "p",
        "舊幾何",
        "原說明",
        JSON.stringify(point.geometry),
        "2025-01-01T00:00:00Z",
      );
    const original = Object.fromEntries(
      ["projects", "events", "photos", "project_features"].map((table) => [
        table,
        old.prepare(`SELECT * FROM ${table}`).all(),
      ]),
    );
    old.close();
    current = await openDatabase(filename);
    for (const [table, rows] of Object.entries(original)) {
      const { results } = await current.prepare(`SELECT * FROM ${table}`).all();
      for (let i = 0; i < rows.length; i++)
        for (const [key, value] of Object.entries(rows[i]))
          assert.deepEqual(results[i][key], value, `${table}.${key}`);
    }
    const row = await current
      .prepare("SELECT * FROM events WHERE id='e'")
      .first();
    assert.equal(row.record_kind, null);
    assert.equal(row.date_precision, "datetime");
    const feature = await current
      .prepare("SELECT * FROM project_features WHERE id='f'")
      .first();
    assert.equal(feature.event_id, null);
    assert.deepEqual(JSON.parse(feature.style), {});
  } finally {
    current?.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("record kind is explicit or derived from legacy category and rejects unknown values", () => {
  assert.equal(typeof records.recordKind, "function");
  assert.equal(records.recordKind({ category: "survey" }), "survey");
  assert.equal(records.recordKind({ category: "rainfall" }), "event");
  assert.equal(
    records.recordKind({ record_kind: "simulation", category: "survey" }),
    "simulation",
  );
  assert.equal(
    validateEvent({ ...event, record_kind: "research" }).record_kind,
    "research",
  );
  for (const record_kind of ["unknown", null, 1])
    assert.throws(() => validateEvent({ ...event, record_kind }));
});

test("date precision accepts real dates and null without fabricating time, preserving omitted update fields", () => {
  assert.equal(
    validateEvent({
      ...event,
      date_precision: "date",
      occurred_at: "2024-02-29",
    }).occurred_at,
    "2024-02-29",
  );
  assert.equal(
    validateEvent({ ...event, date_precision: "none", occurred_at: null })
      .occurred_at,
    null,
  );
  const existing = {
    ...event,
    record_kind: "simulation",
    date_precision: "date",
    occurred_at: "2024-02-29",
  };
  const updated = validateEvent(
    { title: "改名", description: "", url: "" },
    existing,
  );
  assert.equal(updated.occurred_at, existing.occurred_at);
  assert.equal(updated.date_precision, "date");
  assert.equal(updated.record_kind, "simulation");
  for (const body of [
    { date_precision: "date", occurred_at: "2025-02-29" },
    { date_precision: "date", occurred_at: "2024-02-30" },
    { date_precision: "date", occurred_at: "2024-01-01T00:00:00Z" },
    { date_precision: "none", occurred_at: "" },
    { date_precision: "none", occurred_at: "2024-01-01" },
    { date_precision: "datetime", occurred_at: null },
    { date_precision: "unknown", occurred_at: null },
  ])
    assert.throws(() => validateEvent({ ...event, ...body }));
  assert.throws(() =>
    validateEvent(
      { title: "改名", description: "", date_precision: "none" },
      existing,
    ),
  );
});

test("HTTP sources are stored and classified without any transport while HTTP PDF remains blocked", async () => {
  assert.equal(
    validateEvent({ ...event, url: "http://example.com/source" }).url,
    "http://example.com/source",
  );
  let calls = 0;
  const transport = async () => {
    calls++;
    throw new Error("HTTP must not be fetched");
  };
  assert.deepEqual(
    await inspectMedia("http://example.com/source", "atlas.example", transport),
    { kind: "external", reason: "http", verified: true },
  );
  await assert.rejects(
    pdfResponse(
      "http://example.com/source",
      new Request("https://atlas.example/api/events/e/pdf"),
      {},
      transport,
    ),
  );
  assert.equal(calls, 0);
  for (const url of [
    "http://user:pass@example.com",
    "javascript:alert(1)",
    "data:text/html,hi",
  ])
    assert.throws(() => validateEvent({ ...event, url }));
});

test("GIF keeps original bytes and enforces signature, dimensions, size and shared media count", () => {
  const [photo] = validatePhotos([gif]);
  assert.equal(photo.mime, "image/gif");
  assert.deepEqual(
    photo.bytes,
    new Uint8Array(Buffer.from(gif.split(",")[1], "base64")),
  );
  const variant = (change) => {
    const bytes = Buffer.from(gif.split(",")[1], "base64");
    change(bytes);
    return "data:image/gif;base64," + bytes.toString("base64");
  };
  assert.equal(
    validatePhotos([variant((bytes) => (bytes[4] = 55))])[0].mime,
    "image/gif",
  );
  for (const bad of [
    variant((bytes) => (bytes[0] = 0)),
    variant((bytes) => bytes.writeUInt16LE(0, 6)),
    variant((bytes) => bytes.writeUInt16LE(8193, 6)),
    variant((bytes) => {
      bytes.writeUInt16LE(8192, 6);
      bytes.writeUInt16LE(8192, 8);
    }),
    "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///w==",
  ])
    assert.throws(() => validatePhotos([bad]));
  assert.throws(() => validatePhotos(Array(6).fill(gif)));
  assert.throws(() =>
    validatePhotos([
      "data:image/gif;base64," +
        Buffer.alloc(1024 * 1024 + 1).toString("base64"),
    ]),
  );
});

test("GIF rejects truncated block streams and frames larger than their logical canvas", () => {
  const input = (bytes) =>
    "data:image/gif;base64," + Buffer.from(bytes).toString("base64");
  const original = Buffer.from(gif.split(",")[1], "base64");
  const noFrame = Buffer.concat([
    original.subarray(0, 13),
    Buffer.from([0x3b]),
  ]);
  assert.throws(() => validatePhotos([input(noFrame)]));
  const hugeFrame = Buffer.from(original),
    frame = hugeFrame.indexOf(0x2c);
  hugeFrame.writeUInt16LE(8193, frame + 5);
  assert.throws(() => validatePhotos([input(hugeFrame)]));
  assert.throws(() =>
    validatePhotos([
      input(
        Buffer.concat([
          original.subarray(0, original.length - 3),
          Buffer.from([0x3b]),
        ]),
      ),
    ]),
  );
});

test("GIF rejects malformed control extensions and undecodable LZW data before persistence", () => {
  const malformed = Buffer.from("47494638396101000100800000000000ffffff21f90100002c000000000100010000020144003b", "hex");
  assert.throws(() => validatePhotos(["data:image/gif;base64," + malformed.toString("base64")]));
  const original = Buffer.from(gif.split(",")[1], "base64"), frame = original.indexOf(0x2c);
  original[frame + 12] = 0xff;
  assert.throws(() => validatePhotos(["data:image/gif;base64," + original.toString("base64")]));
});

test("annotation properties preserve validated style and association through GeoJSON", () => {
  assert.equal(typeof annotations.normalizeAnnotationStyle, "function");
  const style = annotations.normalizeAnnotationStyle({
    color: "#aabbcc",
    opacity: 0.5,
    lineStyle: "dash",
    pointShape: "triangle",
  });
  assert.equal(annotations.DEFAULT_ANNOTATION_STYLE.pointShape, "square");
  const [row] = annotations.readAnnotations({
    type: "Feature",
    properties: { name: point.name, event_id: "event-1", style },
    geometry: point.geometry,
  });
  assert.equal(row.event_id, "event-1");
  assert.deepEqual(row.style, style);
  assert.deepEqual(
    annotations.readAnnotations(annotations.featureCollection([row])),
    [row],
  );
  for (const invalid of [
    { color: "red" },
    { weight: 0 },
    { opacity: 1.01 },
    { fillOpacity: -1 },
    { lineStyle: "custom" },
    { pointSize: 33 },
    { pointShape: "star" },
    { __unsupported: true },
  ])
    assert.throws(() => annotations.normalizeAnnotationStyle(invalid));
});

test("KML imports safe local StyleMap and preserves custom styles without importing event association", () => {
  const xml = `<kml xmlns="http://www.opengis.net/kml/2.2"><Document><Style id="blue"><LineStyle><color>80112233</color><width>4</width></LineStyle><PolyStyle><color>400000ff</color></PolyStyle><IconStyle><Icon><href>https://example.com/icon.png</href></Icon></IconStyle></Style><StyleMap id="normal"><Pair><key>normal</key><styleUrl>#blue</styleUrl></Pair></StyleMap><Placemark><name>測點</name><styleUrl>#normal</styleUrl><ExtendedData><Data name="event_id"><value>foreign-event</value></Data></ExtendedData><Point><coordinates>121,24</coordinates></Point></Placemark></Document></kml>`;
  const [row] = readKml(xml);
  assert.ok(row.style, "KML must retain style");
  assert.equal(row.style.color, "#332211");
  assert.equal(row.style.opacity, 128 / 255);
  assert.equal(row.style.fillColor, "#ff0000");
  assert.equal(row.style.fillOpacity, 64 / 255);
  assert.equal(row.style.weight, 4);
  assert.equal(row.event_id, null);
  const style = annotations.normalizeAnnotationStyle({
    ...row.style,
    lineStyle: "dot",
    pointShape: "triangle",
    pointSize: 32,
  });
  assert.deepEqual(
    readKml(writeKml([{ ...row, event_id: "local-event", style }]))[0],
    { ...row, event_id: null, style },
  );
  assert.throws(
    () =>
      readKml(xml.replace("#normal", "https://example.com/style.kml#normal")),
    /樣式|style|外部/i,
  );
});

test("annotation partial updates preserve geometry and reject unsupported mutations", () => {
  assert.equal(typeof annotations.normalizeAnnotationUpdate, "function");
  const existing = {
    ...point,
    event_id: "event-1",
    style: annotations.normalizeAnnotationStyle({ color: "#ff0000" }),
  };
  const row = annotations.normalizeAnnotationUpdate(
    { name: "新名稱" },
    existing,
  );
  assert.deepEqual(row, { ...existing, name: "新名稱" });
  for (const body of [
    { geometry: point.geometry },
    { project_id: "other" },
    { style: { opacity: 2 } },
    { event_id: "bad/id" },
    [],
  ])
    assert.throws(() => annotations.normalizeAnnotationUpdate(body, existing));
});

test("legacy public annotation rows with null style remain renderable while submitted null style is rejected", () => {
  const collection = annotations.featureCollection([{ ...point, style: null }]);
  assert.deepEqual(
    collection.features[0].properties.style,
    annotations.DEFAULT_ANNOTATION_STYLE,
  );
  assert.throws(() =>
    annotations.readAnnotations({
      type: "Feature",
      properties: { name: "x", style: null },
      geometry: point.geometry,
    }),
  );
});

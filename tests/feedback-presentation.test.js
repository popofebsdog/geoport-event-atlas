import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as timeline from "../src/lib/timeline.js";
const { filterEvents, chronologicalEvents, formatEventTime } = timeline;
import * as media from "../src/lib/media.js";

test("date-only records show the recorded day without inventing a clock time; undated records are explicit", () => {
  assert.equal(formatEventTime("2026-12-03", "date"), "2026/12/03");
  assert.equal(formatEventTime(null, "none"), "無日期");
  assert.match(
    formatEventTime("2026-12-03T02:15:00.000Z", "datetime"),
    /10:15/,
  );
});
test("Taiwan date filters handle date-only and undated records without crashing or fabricating dates", () => {
  const rows = [
    { id: "none", occurred_at: null, date_precision: "none" },
    { id: "day", occurred_at: "2026-12-03", date_precision: "date" },
    {
      id: "timed",
      occurred_at: "2026-12-02T18:00:00Z",
      date_precision: "datetime",
    },
    { id: "outside", occurred_at: "2026-12-04", date_precision: "date" },
  ];
  let selected;
  assert.doesNotThrow(
    () =>
      (selected = filterEvents(rows, { from: "2026-12-03", to: "2026-12-03" })),
  );
  assert.deepEqual(
    selected.map((x) => x.id),
    ["day", "timed"],
  );
  assert.equal(filterEvents(rows).length, 4);
});
test("undated records sort after dated records with stable ties and without mutating source", () => {
  const rows = [
    { id: "a-none", occurred_at: null },
    { id: "z-day", occurred_at: "2026-12-03", date_precision: "date" },
    { id: "earlier", occurred_at: "2026-12-02T12:00:00Z" },
  ];
  assert.deepEqual(
    chronologicalEvents(rows).map((x) => x.id),
    ["earlier", "z-day", "a-none"],
  );
  assert.equal(rows[0].id, "a-none");
});
test("HTTP monitoring links are classified as external only and never become a mixed-content iframe", () => {
  const result = media.linkedMedia(
    "http://140.113.21.54/GeoSlop/trafficlight.html",
  );
  assert.equal(result.kind, "external");
  assert.equal(result.reason, "http");
  assert.equal(result.src, "http://140.113.21.54/GeoSlop/trafficlight.html");
  for (const url of [
    "javascript:alert(1)",
    "data:text/html,hello",
    "https://user:pass@example.com",
  ])
    assert.equal(media.linkedMedia(url).kind, "none");
});
test("animated GIF preparation preserves the complete original animation bytes", async () => {
  assert.equal(
    typeof media.prepareGif,
    "function",
    "a separate GIF preparation path is available",
  );
  const bytes = await readFile(
    new URL("./fixtures/two-frame.gif", import.meta.url),
  );
  const result = await media.prepareGif(
    new File([bytes], "animation.gif", { type: "image/gif" }),
  );
  assert.match(result, /^data:image\/gif;base64,/);
  assert.deepEqual(Buffer.from(result.split(",")[1], "base64"), bytes);
});
test("GIF preparation rejects forged, oversized and unreasonable-dimension inputs before returning a URL", async () => {
  assert.equal(typeof media.prepareGif, "function");
  for (const file of [
    new File(["not a GIF"], "bad.gif", { type: "image/gif" }),
    new File([new Uint8Array(1024 * 1024 + 1)], "large.gif", {
      type: "image/gif",
    }),
    new File(["GIF89a\xff\xff\xff\xff;"], "dimensions.gif", {
      type: "image/gif",
    }),
  ])
    await assert.rejects(media.prepareGif(file));
});

test("the four record kinds have distinct labelled shapes rather than color-only differentiation", () => {
  assert.equal(typeof timeline.recordVisual, "function");
  const variants = ["event", "survey", "simulation", "research"].map(
    (record_kind) => timeline.recordVisual({ record_kind }),
  );
  assert.equal(new Set(variants.map((x) => x.shape)).size, 4);
  assert.equal(new Set(variants.map((x) => x.color)).size, 4);
  assert.ok(variants.every((x) => x.label));
  assert.equal(timeline.recordVisual({ category: "survey" }).kind, "survey");
});

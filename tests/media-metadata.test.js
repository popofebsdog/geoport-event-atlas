import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { openDatabase } from "../server/database.js";
import { createExpressApp } from "../server/express-app.js";
import api from "../server/app.js";
const png = await readFile(new URL("./fixtures/comparison-left.png", import.meta.url));
const gif = await readFile(new URL("./fixtures/two-frame.gif", import.meta.url));

for (const runtime of ["Node HTTP", "Worker Fetch"]) test(`${runtime} returns authoritative MIME with unchanged photo IDs and bytes in one list query`, async t => {
  const db = await openDatabase(":memory:");
  let queries = 0, server;
  const env = { DB: { prepare(...args) { queries++; return db.prepare(...args); }, batch: (...args) => db.batch(...args) },
    ADMIN_TOKEN: "test-media-only", ALLOWED_ORIGINS: "http://localhost:5196", LOCAL_DEV: "true" };
  let request;
  if (runtime === "Node HTTP") {
    server = http.createServer(createExpressApp({ env, publicUrl: "http://localhost" }));
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    request = (path, options) => fetch(`http://127.0.0.1:${server.address().port}${path}`, options);
  } else request = (path, options) => api.fetch(new Request("http://localhost" + path, options), env);
  t.after(async () => { if (server) await new Promise(resolve => server.close(resolve)); db.close(); });
  const json = async (path, method, body) => {
    const response = await request(path, { method, headers: { Origin: "http://localhost:5196", Authorization: "Bearer test-media-only", "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
    assert.ok(response.ok, await response.clone().text());
    return response.json();
  };
  const project = await json("/api/projects", "POST", { name: "分離媒體驗收", lat: 24, lng: 121 });
  const fields = { title: "照片與動畫", description: "", occurred_at: null, date_precision: "none", record_kind: "event", url: "" };
  const created = await json(`/api/projects/${project.id}/events`, "POST", { ...fields, photos: ["data:image/png;base64," + png.toString("base64"), "data:image/gif;base64," + gif.toString("base64")], photo_media: [{ id: "forged", mime: "image/png" }] });
  assert.equal(created.photos.length, 2);
  assert.deepEqual(created.photo_media, [{ id: created.photos[0], mime: "image/png" }, { id: created.photos[1], mime: "image/gif" }]);
  queries = 0;
  const list = await json(`/api/projects/${project.id}/events`, "GET");
  assert.equal(queries, 1, "metadata shares the event list query, without per-photo queries");
  assert.deepEqual(list.items[0].photos, created.photos);
  assert.deepEqual(list.items[0].photo_media, created.photo_media);
  const updated = await json(`/api/events/${created.id}`, "PUT", { ...fields, title: "改名保留媒體", photos: created.photos, photo_media: created.photos.map(id => ({ id, mime: "image/png" })) });
  assert.deepEqual(updated.photo_media, created.photo_media, "client metadata cannot relabel an existing GIF");
  for (const [index, bytes, mime] of [[0, png, "image/png"], [1, gif, "image/gif"]]) {
    const response = await request(`/api/photos/${created.photos[index]}`);
    assert.equal(response.headers.get("content-type"), mime);
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), new Uint8Array(bytes));
  }
});

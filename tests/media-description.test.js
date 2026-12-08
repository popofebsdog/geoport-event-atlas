import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openDatabase } from "../server/database.js";
import { validateEvent, InputError } from "../server/validation.js";
import { createExpressApp } from "../server/express-app.js";
import api from "../server/app.js";

const fields = { title: "匯入內容", description: "主要敘述", occurred_at: null,
  date_precision: "none", record_kind: "survey", url: "" };
const supplementary = "第一張：坡面全景\n第二張：裂隙細節 <script>純文字</script>";
const png = await readFile(new URL("./fixtures/comparison-left.png", import.meta.url));
const gif = await readFile(new URL("./fixtures/two-frame.gif", import.meta.url));

test("0007 upgrades existing records without changing any field, attachment ID, MIME or bytes and is restart safe", async () => {
  const directory = await mkdtemp(join(tmpdir(), "atlas-media-description-"));
  const filename = join(directory, "old.sqlite");
  let db;
  try {
    const old = new DatabaseSync(filename);
    old.exec("PRAGMA foreign_keys=ON; CREATE TABLE atlas_migrations(name TEXT PRIMARY KEY)");
    for (const name of (await readdir(new URL("../migrations/", import.meta.url))).filter(name => /^000[1-6]_/.test(name)).sort()) {
      old.exec(await readFile(new URL("../migrations/" + name, import.meta.url), "utf8"));
      old.prepare("INSERT INTO atlas_migrations VALUES (?)").run(name);
    }
    old.prepare("INSERT INTO projects(id,name,lat,lng,created_at) VALUES (?,?,?,?,?)").run("p", "舊專案", 24, 121, "2025-01-01");
    old.prepare("INSERT INTO events(id,project_id,title,description,occurred_at,url,created_at,category,source,record_kind,date_precision) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .run("e", "p", "舊紀錄", "原主要敘述", "", "https://example.com/", "2025-01-01", "survey", "原來源", "survey", "none");
    for (const [id, mime, bytes] of [["png", "image/png", png], ["gif", "image/gif", gif]])
      old.prepare("INSERT INTO photos VALUES (?,?,?,?)").run(id, "e", mime, bytes);
    const original = Object.fromEntries(["projects", "events", "photos"].map(table => [table, old.prepare(`SELECT * FROM ${table} ORDER BY id`).all()]));
    old.close();
    db = await openDatabase(filename);
    for (const [table, rows] of Object.entries(original)) {
      const { results } = await db.prepare(`SELECT * FROM ${table} ORDER BY id`).all();
      assert.equal(results.length, rows.length);
      rows.forEach((row, index) => {
        for (const [key, value] of Object.entries(row)) assert.deepEqual(results[index][key], value, `${table}.${key}`);
      });
    }
    assert.equal((await db.prepare("SELECT * FROM events WHERE id='e'").first()).media_description, "");
    await db.prepare("UPDATE events SET media_description=? WHERE id='e'").bind(supplementary).run();
    db.close(); db = await openDatabase(filename);
    assert.equal((await db.prepare("SELECT * FROM events WHERE id='e'").first()).media_description, supplementary);
    const column = (await db.prepare("PRAGMA table_info(events)").all()).results.find(item => item.name === "media_description");
    assert.equal(column.notnull, 1);
    assert.equal(column.dflt_value, "''");
  } finally {
    db?.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("supplementary description is independent, optional on create and preserved on omitted update", () => {
  assert.equal(validateEvent(fields).media_description, "");
  const saved = validateEvent({ ...fields, media_description: "  " + supplementary + "  " });
  assert.equal(saved.media_description, supplementary);
  assert.equal(saved.description, fields.description);
  assert.equal(validateEvent(fields, saved).media_description, supplementary);
  assert.equal(validateEvent({ ...fields, media_description: "" }, saved).media_description, "");
  assert.equal(validateEvent({ ...fields, media_description: "字".repeat(5000) }).media_description.length, 5000);
});

test("supplementary description rejects explicit null, nonstrings and more than 5000 characters", () => {
  for (const media_description of [null, 3, false, [], {}, "字".repeat(5001)])
    for (const existing of [undefined, { ...fields, media_description: supplementary }])
      assert.throws(() => validateEvent({ ...fields, media_description }, existing), InputError);
});

for (const runtime of ["Node HTTP", "Worker Fetch"]) {
  test(`${runtime} persists supplementary text while omitted updates preserve attachments and explicit empty clears only text`, async t => {
    const { db, request } = await setup(t, runtime);
    const project = await json(request, "/api/projects", "POST", { name: "本機媒體契約", lat: 24, lng: 121 });
    const path = `/api/projects/${project.id}/events`;
    const plain = await json(request, path, "POST", fields);
    assert.equal(plain.media_description, "");
    const created = await json(request, path, "POST", { ...fields, media_description: supplementary,
      photos: ["data:image/png;base64," + png.toString("base64"), "data:image/gif;base64," + gif.toString("base64")],
      photo_media: [{ id: "forged", mime: "image/tiff" }] });
    assert.equal(created.description, fields.description);
    assert.equal(created.media_description, supplementary);
    const expectedMetadata = created.photos.map((id, index) => ({ id, mime: index ? "image/gif" : "image/png" }));
    assert.deepEqual(created.photo_media, expectedMetadata);
    const editPath = `/api/events/${created.id}`;
    const preserved = await json(request, editPath, "PUT", { ...fields, description: "只改主要敘述", photos: created.photos });
    assert.equal(preserved.media_description, supplementary);
    assert.equal(preserved.description, "只改主要敘述");
    assert.deepEqual(preserved.photos, created.photos);
    assert.deepEqual(preserved.photo_media, expectedMetadata);
    const list = await json(request, path, "GET");
    const reloaded = list.items.find(item => item.id === created.id);
    assert.equal(reloaded.media_description, supplementary);
    assert.equal(JSON.parse(JSON.stringify({ events: list.items })).events.find(item => item.id === created.id).media_description, supplementary);
    const cleared = await json(request, editPath, "PUT", { ...fields, media_description: "" });
    assert.equal(cleared.media_description, "");
    assert.deepEqual(cleared.photos, created.photos);
    assert.deepEqual(cleared.photo_media, expectedMetadata);
    for (const [index, bytes] of [png, gif].entries()) {
      const response = await request(`/api/photos/${created.photos[index]}`);
      assert.equal(response.headers.get("content-type"), expectedMetadata[index].mime);
      assert.deepEqual(new Uint8Array(await response.arrayBuffer()), new Uint8Array(bytes));
    }
    assert.equal((await db.prepare("SELECT * FROM events WHERE id=?").bind(created.id).first()).media_description, "");
  });

  test(`${runtime} rejects invalid supplementary text atomically and still rejects TIFF imports`, async t => {
    const { request } = await setup(t, runtime);
    const project = await json(request, "/api/projects", "POST", { name: "拒絕無效媒體說明", lat: 24, lng: 121 });
    const path = `/api/projects/${project.id}/events`;
    const created = await json(request, path, "POST", { ...fields, media_description: supplementary });
    for (const media_description of [null, 3, false, [], {}, "x".repeat(5001)]) {
      for (const [url, method] of [[path, "POST"], [`/api/events/${created.id}`, "PUT"]]) {
        const response = await request(url, options(method, { ...fields, title: "不得寫入", media_description }));
        assert.equal(response.status, 400, `${method}: ${JSON.stringify(media_description).slice(0, 35)}`);
      }
    }
    const tiff = await request(path, options("POST", { ...fields, photos: ["data:image/tiff;base64,SUkqAA=="] }));
    assert.equal(tiff.status, 400);
    const list = await json(request, path, "GET");
    assert.equal(list.items.length, 1);
    assert.equal(list.items[0].title, fields.title);
    assert.equal(list.items[0].media_description, supplementary);
  });

  test(`${runtime} omitted supplementary text preserves a newer concurrent value at write time`, async t => {
    let pauseNextRead = false, releaseRead, signalRead;
    const gate = new Promise(resolve => { releaseRead = resolve; });
    const readReady = new Promise(resolve => { signalRead = resolve; });
    const { request } = await setup(t, runtime, db => {
      const wrap = (statement, sql) => ({
        bind(...values) { return wrap(statement.bind(...values), sql); },
        async first() {
          const row = await statement.first();
          if (pauseNextRead && sql === "SELECT * FROM events WHERE id=?") {
            pauseNextRead = false;
            signalRead();
            await gate;
          }
          return row;
        },
        all: () => statement.all(), run: () => statement.run(), runSync: () => statement.runSync(),
      });
      return { prepare: sql => wrap(db.prepare(sql), sql), batch: statements => db.batch(statements) };
    });
    const project = await json(request, "/api/projects", "POST", { name: "並行保存", lat: 24, lng: 121 });
    const path = `/api/projects/${project.id}/events`;
    const created = await json(request, path, "POST", { ...fields, media_description: supplementary });
    let omitted;
    try {
      pauseNextRead = true;
      omitted = request(`/api/events/${created.id}`, options("PUT", { ...fields, description: "舊客戶端只改主要敘述" }));
      // A has read the old row; B commits before A can validate or write it.
      let deadline;
      try {
        await Promise.race([readReady, new Promise((_, reject) => {
          deadline = setTimeout(() => reject(new Error("The first update did not reach the controlled read gate")), 5000);
        })]);
      } finally { clearTimeout(deadline); }
      const newer = await json(request, `/api/events/${created.id}`, "PUT", { ...fields, media_description: "另一位使用者的新補充說明" });
      assert.equal(newer.media_description, "另一位使用者的新補充說明");
      releaseRead();
      const response = await omitted;
      assert.equal(response.status, 200);
      assert.equal((await response.json()).media_description, newer.media_description);
      const list = await json(request, path, "GET");
      assert.equal(list.items[0].media_description, newer.media_description);
      assert.equal(list.items[0].description, "舊客戶端只改主要敘述");
    } finally {
      releaseRead();
      await omitted;
    }
  });
}

const options = (method, body) => ({ method, headers: { Origin: "http://localhost:5196", Authorization: "Bearer test-media-description", "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
async function json(request, path, method, body) {
  const response = await request(path, options(method, body));
  assert.ok(response.ok, await response.clone().text());
  return response.json();
}
async function setup(t, runtime, wrapDatabase = db => db) {
  const db = await openDatabase(":memory:");
  const env = { DB: wrapDatabase(db), ADMIN_TOKEN: "test-media-description", ALLOWED_ORIGINS: "http://localhost:5196", LOCAL_DEV: "true" };
  let server, request;
  if (runtime === "Node HTTP") {
    server = http.createServer(createExpressApp({ env, publicUrl: "http://localhost" }));
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    request = (path, options) => fetch(`http://127.0.0.1:${server.address().port}${path}`, options);
  } else request = (path, options) => api.fetch(new Request("http://localhost" + path, options), env);
  t.after(async () => { if (server) await new Promise(resolve => server.close(resolve)); db.close(); });
  return { db, request };
}

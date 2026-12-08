import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { openDatabase } from "../server/database.js";
import { createExpressApp } from "../server/express-app.js";
import api from "../server/app.js";

const png = await readFile(new URL("./fixtures/comparison-left.png", import.meta.url));
const gif = await readFile(new URL("./fixtures/two-frame.gif", import.meta.url));
const media = ["data:image/png;base64," + png.toString("base64"), "data:image/gif;base64," + gif.toString("base64")];
const fields = { title: "重試不得重複建立", description: "主要敘述", media_description: "照片與GIF的補充說明",
  date_precision: "none", occurred_at: null, record_kind: "survey", url: "" };

// These API regressions do not simulate the browser's 15-second timer; the
// independent browser test covers that phase with a genuinely committed POST.
for (const runtime of ["Node HTTP", "Worker Fetch"]) {
  test(`${runtime} retries a committed POST whose response body was lost without duplicating the record or attachments`, async t => {
    const { request, db, path } = await setup(t, runtime);
    const body = { ...fields, photos: media, submission_id: crypto.randomUUID() };
    const first = await request(path, "POST", body);
    assert.equal(first.status, 201);
    // Commit is real. The caller never receives/parses the created event ID.
    await first.body.cancel();
    const before = (await db.prepare("SELECT * FROM events").all()).results;
    assert.equal(before.length, 1);
    const originalMedia = (await db.prepare("SELECT * FROM photos ORDER BY id").all()).results;
    assert.equal(originalMedia.length, 2);
    const retry = await request(path, "POST", body);
    assert.ok(retry.ok, await retry.clone().text());
    const retried = await retry.json();
    assert.ok(Array.isArray(retried.photos), "receipts must preserve the public photo-ID array shape");
    assert.ok(Array.isArray(retried.photo_media), "receipts must preserve authoritative metadata as an array");
    assert.equal(retried.id, before[0].id, "retry must acknowledge the already committed record");
    assert.deepEqual((await db.prepare("SELECT * FROM photos ORDER BY id").all()).results, originalMedia, "retry cannot replace IDs, MIME or bytes");
    const list = await (await request(path)).json();
    assert.equal(list.items.length, 1);
    assert.equal(list.items[0].media_description, fields.media_description);
  });

  test(`${runtime} rejects reusing a submission identity for a different payload instead of claiming another success`, async t => {
    const { request, path } = await setup(t, runtime);
    const body = { ...fields, photos: media, submission_id: crypto.randomUUID() };
    const first = await request(path, "POST", body);
    assert.equal(first.status, 201);
    await first.body.cancel();
    const conflict = await request(path, "POST", { ...body, title: "改過內容不等於同一次提交" });
    assert.equal(conflict.status, 409);
    assert.equal(typeof (await conflict.json()).error, "string");
    const list = await (await request(path)).json();
    assert.equal(list.items.length, 1);
    assert.equal(list.items[0].title, fields.title);
  });

  test(`${runtime} retrying an edit with a new attachment keeps the first committed photo identity`, async t => {
    const { request, db, path } = await setup(t, runtime);
    const created = await request(path, "POST", { ...fields, photos: [media[1]] }).then(response => response.json());
    const edit = { ...fields, description: "保留原GIF，新增一張照片", photos: [...created.photos, media[0]], submission_id: crypto.randomUUID() };
    const editPath = `/api/events/${created.id}`;
    const first = await request(editPath, "PUT", edit);
    assert.equal(first.status, 200);
    await first.body.cancel();
    const originalMedia = (await db.prepare("SELECT * FROM photos ORDER BY id").all()).results;
    assert.equal(originalMedia.length, 2);
    const retry = await request(editPath, "PUT", edit);
    assert.equal(retry.status, 200);
    assert.equal((await retry.json()).id, created.id);
    const after = (await db.prepare("SELECT * FROM photos ORDER BY id").all()).results;
    assert.deepEqual(after.map(photo => photo.id), originalMedia.map(photo => photo.id), "PUT retries must not regenerate uploaded photo IDs");
    assert.deepEqual(after, originalMedia, "the original MIME and photo bytes must also survive the retry");
    assert.equal((await request(path).then(response => response.json())).items.length, 1);
  });

  test(`${runtime} concurrent identical submissions commit exactly one record, attachment set and receipt`, async t => {
    let active = false, arrivals = 0, release;
    const gate = new Promise(resolve => { release = resolve; });
    const { request, db, path } = await setup(t, runtime, database => ({
      prepare: sql => database.prepare(sql),
      async batch(statements) {
        if (active) {
          if (++arrivals === 2) release();
          await gate;
        }
        return database.batch(statements);
      },
    }));
    const body = { ...fields, photos: media, submission_id: crypto.randomUUID() };
    const deadline = setTimeout(() => release(), 3000);
    try {
      active = true;
      const responses = await Promise.all([request(path, "POST", body), request(path, "POST", body)]);
      assert.equal(arrivals, 2, "both requests must reach the write before either commits");
      assert.deepEqual(responses.map(response => response.status), [201, 201]);
      assert.deepEqual(await responses[0].json(), await responses[1].json());
      assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM events").first()).n, 1);
      assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM photos").first()).n, 2);
      assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM submission_receipts").first()).n, 1);
    } finally { clearTimeout(deadline); release(); }
  });

  test(`${runtime} a failed atomic batch leaves no receipt or partial data and the same key can be retried`, async t => {
    let fail = false;
    const { request, db, path } = await setup(t, runtime, database => ({
      prepare: sql => database.prepare(sql),
      batch: statements => database.batch(fail ? [...statements, database.prepare("INSERT INTO deliberately_missing_table VALUES (1)")] : statements),
    }));
    const body = { ...fields, photos: media, submission_id: crypto.randomUUID() };
    fail = true;
    assert.equal((await request(path, "POST", body)).status, 503);
    for (const table of ["events", "photos", "submission_receipts"])
      assert.equal((await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first()).n, 0);
    fail = false;
    const saved = await request(path, "POST", body);
    assert.equal(saved.status, 201);
    const replay = await request(path, "POST", body);
    assert.equal(replay.status, 201);
    assert.deepEqual(await replay.json(), await saved.json());
  });

  test(`${runtime} an old PUT retry returns its original result without overwriting a later edit`, async t => {
    const { request, path } = await setup(t, runtime);
    const created = await request(path, "POST", fields).then(response => response.json());
    const editPath = `/api/events/${created.id}`;
    const body = { ...fields, description: "第一版", photos: media, submission_id: crypto.randomUUID() };
    const original = await request(editPath, "PUT", body).then(response => response.json());
    assert.equal(original.description, "第一版");
    await request(editPath, "PUT", { ...fields, description: "已成功的第二版", media_description: "新補述", submission_id: crypto.randomUUID() });
    const replay = await request(editPath, "PUT", body);
    assert.equal(replay.status, 200);
    assert.deepEqual(await replay.json(), original);
    const current = await request(path).then(response => response.json());
    assert.equal(current.items[0].description, "已成功的第二版");
    assert.equal(current.items[0].media_description, "新補述");
  });

  test(`${runtime} deleted records leave a consumed identity and cannot be recreated by an old POST or PUT`, async t => {
    const { request, db, path } = await setup(t, runtime);
    const body = { ...fields, photos: media, submission_id: crypto.randomUUID() };
    const saved = await request(path, "POST", body).then(response => response.json());
    assert.ok(Array.isArray(saved.photos));
    const editPath = `/api/events/${saved.id}`;
    const edit = { ...fields, photos: saved.photos, submission_id: crypto.randomUUID() };
    assert.equal((await request(editPath, "PUT", edit)).status, 200);
    assert.equal((await request(editPath, "DELETE")).status, 200);
    assert.equal((await request(path, "POST", body)).status, 410);
    assert.equal((await request(editPath, "PUT", edit)).status, 410);
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM events").first()).n, 0);
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM photos").first()).n, 0);
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM submission_receipts").first()).n, 2);
  });

  test(`${runtime} fingerprints ignore token, JSON property order and ignored metadata but preserve absent, null, empty and photo order`, async t => {
    const { request, path } = await setup(t, runtime);
    const body = { ...fields, url: "", photos: media, submission_id: crypto.randomUUID(), token: "first" };
    const saved = await request(path, "POST", body).then(response => response.json());
    const reordered = Object.fromEntries(Object.entries(body).reverse());
    reordered.token = "fresh";
    reordered.photo_media = [{ id: "spoof", mime: "image/tiff" }];
    const replay = await request(path, "POST", reordered);
    assert.equal(replay.status, 201);
    assert.deepEqual(await replay.json(), saved);
    const absent = { ...body }; delete absent.url;
    for (const variant of [absent, { ...body, lat: null, lng: null }, { ...body, photos: [...media].reverse() }])
      assert.equal((await request(path, "POST", variant)).status, 409);
    assert.equal((await request(`/api/events/${saved.id}`, "PUT", body)).status, 409, "same key cannot change method or target");
    const other = await request("/api/projects", "POST", { name: "不同目標", lat: 25, lng: 122 }).then(response => response.json());
    assert.equal((await request(`/api/projects/${other.id}/events`, "POST", body)).status, 409);
  });

  test(`${runtime} every keyed write and replay requires admin and trusted Origin while legacy PUT policy is unchanged`, async t => {
    const { request, path } = await setup(t, runtime);
    const body = { ...fields, submission_id: crypto.randomUUID() };
    const saved = await request(path, "POST", body).then(response => response.json());
    for (const [target, method, payload] of [[path, "POST", body], [`/api/events/${saved.id}`, "PUT", { ...fields, submission_id: crypto.randomUUID() }]]) {
      for (const overrides of [{ Authorization: "Bearer wrong" }, { Origin: "https://evil.example" }, { Origin: undefined }])
        assert.equal((await request(target, method, payload, overrides)).status, 403);
    }
    assert.equal((await request(`/api/events/${saved.id}`, "PUT", fields, { Origin: undefined })).status, 200);
    const listed = await request(path).then(response => response.json());
    for (const item of listed.items) {
      assert.equal(Object.hasOwn(item, "submission_id"), false);
      assert.equal(Object.hasOwn(item, "fingerprint"), false);
    }
  });

  test(`${runtime} only a committed POST receipt can skip a reused challenge; a fresh identity still fails closed`, async t => {
    const { request, env, path } = await setup(t, runtime);
    const body = { ...fields, submission_id: crypto.randomUUID() };
    const saved = await request(path, "POST", body).then(response => response.json());
    env.LOCAL_DEV = "false"; // No test secret: a first write must now fail closed.
    const fresh = await request(path, "POST", { ...body, submission_id: crypto.randomUUID() });
    assert.equal(fresh.status, 403);
    const replay = await request(path, "POST", { ...body, token: "a different or expired token" });
    assert.equal(replay.status, 201);
    assert.deepEqual(await replay.json(), saved);
    assert.equal((await request(path).then(response => response.json())).items.length, 1);
  });

  test(`${runtime} validates optional UUIDs but preserves distinct unkeyed creates`, async t => {
    const { request, path } = await setup(t, runtime);
    for (const submission_id of [null, 1, "", "not-a-uuid", "../unsafe", "a".repeat(200)])
      assert.equal((await request(path, "POST", { ...fields, submission_id })).status, 400);
    const first = await request(path, "POST", fields).then(response => response.json());
    const second = await request(path, "POST", fields).then(response => response.json());
    assert.notEqual(first.id, second.id, "same content in two independent forms is not globally deduplicated");
    assert.equal((await request(path).then(response => response.json())).items.length, 2);
  });
}

async function setup(t, runtime, wrapDatabase = db => db) {
  const db = await openDatabase(":memory:");
  let env = { DB: wrapDatabase(db), ADMIN_TOKEN: "retry-isolated-test", ALLOWED_ORIGINS: "http://localhost:5196", LOCAL_DEV: "true" };
  let server, send;
  if (runtime === "Node HTTP") {
    const app = createExpressApp({ env, publicUrl: "http://localhost" });
    env = app.locals.env;
    server = http.createServer(app);
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    send = (path, options) => fetch(`http://127.0.0.1:${server.address().port}${path}`, options);
  } else send = (path, options) => api.fetch(new Request("http://localhost" + path, options), env);
  t.after(async () => { if (server) await new Promise(resolve => server.close(resolve)); db.close(); });
  const request = (path, method = "GET", body, overrides = {}) => send(path, { method,
    headers: Object.fromEntries(Object.entries({ "Content-Type": "application/json", Origin: "http://localhost:5196", Authorization: "Bearer retry-isolated-test", ...overrides }).filter(([, value]) => value !== undefined)),
    ...(body ? { body: JSON.stringify(body) } : {}) });
  const projectResponse = await request("/api/projects", "POST", { name: "僅記憶體重試測試", lat: 24, lng: 121 });
  assert.equal(projectResponse.status, 201);
  const project = await projectResponse.json();
  return { request, db, env, path: `/api/projects/${project.id}/events` };
}

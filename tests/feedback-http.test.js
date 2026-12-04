import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createAtlasServer } from "../server/node.js";
import { feedbackApiContract } from "./support/feedback-api.js";
import assert from "node:assert/strict";
import { openDatabase } from "../server/database.js";

test("feedback HTTP contracts persist across a real Node server restart", async () => {
  const directory = await mkdtemp(join(tmpdir(), "atlas-feedback-"));
  let server;
  const close = async () => {
    if (server?.listening)
      await new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
  };
  const start = async () => {
    server = await createAtlasServer({
      dbPath: join(directory, "test.sqlite"),
      adminToken: "feedback-test-only",
      allowedOrigins: "http://localhost:5174",
      publicUrl: "http://localhost",
      localDev: true,
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    return `http://127.0.0.1:${server.address().port}`;
  };
  try {
    await feedbackApiContract(await start(), {
      origin: "http://localhost:5174",
      token: "feedback-test-only",
      restart: async () => {
        await close();
        return start();
      },
    });
  } finally {
    await close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("legacy edits preserve the effective record kind when category changes without record_kind", async () => {
  const directory = await mkdtemp(join(tmpdir(), "atlas-legacy-kind-")),
    dbPath = join(directory, "test.sqlite");
  let server;
  try {
    const db = await openDatabase(dbPath);
    await db
      .prepare(
        "INSERT INTO projects(id,name,lat,lng,created_at) VALUES ('p','舊專案',24,121,'2025-01-01')",
      )
      .run();
    await db
      .prepare(
        "INSERT INTO events(id,project_id,title,description,occurred_at,url,created_at,category) VALUES ('e','p','舊現調','','2025-01-01T00:00:00Z','','2025-01-01','survey')",
      )
      .run();
    db.close();
    server = await createAtlasServer({
      dbPath,
      adminToken: "test-key",
      allowedOrigins: "http://localhost:5174",
      publicUrl: "http://localhost",
      localDev: true,
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/api/events/e`,
      {
        method: "PUT",
        headers: {
          Origin: "http://localhost:5174",
          Authorization: "Bearer test-key",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: "調整category",
          description: "",
          occurred_at: "2025-01-01T00:00:00Z",
          category: "other",
        }),
      },
    );
    assert.equal(response.status, 200);
    const row = await response.json();
    assert.equal(row.category, "other");
    assert.equal(row.record_kind, "survey");
    const persisted = await openDatabase(dbPath);
    try {
      assert.equal(
        (
          await persisted
            .prepare("SELECT record_kind FROM events WHERE id='e'")
            .first()
        ).record_kind,
        "survey",
      );
    } finally {
      persisted.close();
    }
  } finally {
    if (server?.listening)
      await new Promise((resolve) => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});

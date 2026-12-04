import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import api from "../server/app.js";

async function registry() {
  const value = await import("../server/routes/api.js").catch(() => null);
  assert.ok(value, "a shared API route manifest is available");
  assert.ok(Array.isArray(value.apiRoutes));
  assert.equal(typeof value.matchRoute, "function");
  return value;
}
test("explicit API route contracts preserve method, identifier and path precision for both transports", async () => {
  const { apiRoutes, matchRoute } = await registry();
  const route = apiRoutes.find(
    (r) => r.method === "GET" && r.path === "/projects/:projectId/events",
  );
  assert.ok(route, "project event route has its own handler");
  assert.deepEqual(
    matchRoute(route, "GET", "/api/projects/project-123/events"),
    { projectId: "project-123" },
  );
  for (const [method, path] of [
    ["HEAD", "/api/projects/project-123/events"],
    ["GET", "/api/projects/project-123/events/"],
    ["GET", "/api/Projects/project-123/events"],
    ["GET", "/api/projects/project_123/events"],
    ["GET", "/api/projects/a%62/events"],
    ["GET", "/api/projects/%E0%A4%A/events"],
    ["POST", "/api/projects/project-123/events"],
  ])
    assert.equal(matchRoute(route, method, path), null);
  assert.equal(
    new Set(apiRoutes.map((r) => r.method + " " + r.path)).size,
    apiRoutes.length,
  );
  assert.ok(
    apiRoutes.every(
      (r) => typeof r.handler === "function" && r.pattern instanceof RegExp,
    ),
  );
});
test("the shared response context keeps route policy separate from controller/domain failures", async () => {
  const context = await import("../server/middleware/context.js").catch(
    () => null,
  );
  assert.ok(
    context,
    "shared request context and policy middleware is available",
  );
  assert.equal(typeof context.createContext, "function");
  assert.equal(typeof context.requestPolicy, "function");
  assert.equal(typeof context.runController, "function");
  const c = context.createContext(
    new Request("https://atlas.example/api/health", {
      headers: { Origin: "https://viewer.example" },
    }),
    { ALLOWED_ORIGINS: "https://viewer.example" },
  );
  assert.equal(context.requestPolicy(c), null);
  const result = await context.runController(c, async () => {
    throw new Error("PRIVATE_DATABASE_PASSWORD");
  });
  assert.equal(result.status, 503);
  assert.equal(
    result.headers.get("Access-Control-Allow-Origin"),
    "https://viewer.example",
  );
  assert.doesNotMatch(await result.text(), /PRIVATE_DATABASE_PASSWORD|stack/i);
});
test("the reorganized Fetch adapter preserves preflight and rejects invalid identifiers before database access", async () => {
  let queries = 0;
  const env = {
    ALLOWED_ORIGINS: "https://viewer.example",
    ADMIN_TOKEN: "architecture-test",
    DB: {
      prepare() {
        queries++;
        throw Error("Unexpected query");
      },
    },
  };
  for (const path of [
    "/api/Health",
    "/api/health/",
    "/api/photos/a%62",
    "/api/photos/%E0%A4%A",
    "/api/photos/a_b",
  ]) {
    const response = await api.fetch(
      new Request("https://atlas.example" + path),
      env,
    );
    assert.equal(response.status, 404, path);
  }
  assert.equal(
    (
      await api.fetch(
        new Request("https://atlas.example/api/health", { method: "HEAD" }),
        env,
      )
    ).status,
    404,
  );
  const preflight = await api.fetch(
    new Request("https://atlas.example/api/unknown", {
      method: "OPTIONS",
      headers: { Origin: "https://viewer.example" },
    }),
    env,
  );
  assert.equal(preflight.status, 204);
  assert.equal(
    preflight.headers.get("Access-Control-Allow-Methods"),
    "GET,POST,PUT,DELETE,OPTIONS",
  );
  assert.equal(queries, 0);
});
test("Worker reachable application modules stay free of Express and Node-only imports", async () => {
  await registry();
  const seen = new Set();
  async function walk(url) {
    if (seen.has(url.href)) return;
    seen.add(url.href);
    const source = await readFile(url, "utf8");
    for (const match of source.matchAll(
      /(?:from\s*|import\s*)["']([^"']+)["']/g,
    )) {
      const name = match[1];
      assert.ok(
        !name.startsWith("node:") && name !== "express",
        "Worker cannot import " + name,
      );
      if (name.startsWith(".")) await walk(new URL(name, url));
    }
  }
  await walk(new URL("../worker/index.js", import.meta.url));
  assert.ok(
    seen.size >= 10,
    "shared controllers and services are part of the Worker graph",
  );
});

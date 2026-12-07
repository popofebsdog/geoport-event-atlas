import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtemp, mkdir, writeFile, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as runtime from "../server/node.js";

const origin = "http://localhost:5174";
const headers = {
  Origin: origin,
  Authorization: "Bearer express-test-only",
  "Content-Type": "application/json",
};
const env = (overrides = {}) => ({
  ADMIN_TOKEN: "express-test-only",
  ALLOWED_ORIGINS: origin,
  LOCAL_DEV: "true",
  ...overrides,
});
const close = (server) =>
  new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
function factory(options = {}) {
  assert.equal(
    typeof runtime.createExpressApp,
    "function",
    "Node exports the real Express app factory",
  );
  return runtime.createExpressApp({
    env: env(),
    publicUrl: "http://localhost",
    ...options,
  });
}
async function running(options) {
  const app = factory(options),
    server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { app, server, base: `http://127.0.0.1:${server.address().port}` };
}
function rawRequest(base, path, options = {}, chunks = []) {
  return new Promise((resolve, reject) => {
    const request = http.request(base, { path, ...options }, (response) => {
      const body = [];
      response.on("data", (chunk) => body.push(chunk));
      response.on("error", reject);
      response.on("end", () =>
        resolve({
          status: response.statusCode,
          headers: response.headers,
          text: Buffer.concat(body).toString("utf8"),
        }),
      );
    });
    request.on("error", reject);
    for (const chunk of chunks) request.write(chunk);
    request.end();
  });
}

test("Express factory mounts a real Router with one explicit registration for every shared route", async () => {
  const app = factory();
  assert.equal(app.get("x-powered-by"), false);
  assert.equal(app.get("trust proxy"), false);
  const { apiRoutes } = await import("../server/routes/api.js");
  const router = app.router.stack.find(
    (layer) => layer.name === "router",
  )?.handle;
  assert.ok(
    router,
    "Express owns a mounted Router rather than forwarding a catch-all Fetch handler",
  );
  const routes = router.stack
    .filter((layer) => layer.route)
    .map((layer) => ({
      path: layer.route.path,
      methods: Object.keys(layer.route.methods),
    }));
  assert.deepEqual(
    routes,
    apiRoutes.map((route) => ({
      path: route.path,
      methods: [route.method.toLowerCase()],
    })),
  );
});

test("Express and shared routing retain exact case, slash, identifier, HEAD and request policy semantics", async () => {
  let reads = 0;
  const server = await running({
    env: env({
      DB: {
        prepare() {
          reads++;
          return {
            bind() {
              return this;
            },
            async all() {
              return { results: [] };
            },
          };
        },
      },
    }),
  });
  try {
    const health = await fetch(server.base + "/api/health");
    assert.deepEqual(await health.json(), { ok: true });
    assert.equal(health.headers.get("x-powered-by"), null);
    for (const path of [
      "/ignored/../api/health",
      "/ignored/%2e%2e/api/health",
      "http://evil.example/api/health",
      "http://evil.example/ignored/../api/health",
    ]) {
      const normalized = await rawRequest(server.base, path);
      assert.equal(
        normalized.status,
        200,
        "Node and Fetch use the same canonical URL path",
      );
      assert.deepEqual(JSON.parse(normalized.text), { ok: true });
    }
    for (const path of [
      "/api/HEALTH",
      "/api/health/",
      "/api/projects/id_/events",
      "/api/projects/%61/events",
      "/api/projects/%ZZ/events",
      "/api/projects/" + "a".repeat(65) + "/events",
    ])
      assert.equal((await fetch(server.base + path)).status, 404, path);
    assert.equal(
      (await fetch(server.base + "/api/health", { method: "HEAD" })).status,
      404,
    );
    assert.equal(reads, 0);
    const list = await fetch(server.base + "/api/projects/valid-id/events", {
      headers: { Origin: origin },
    });
    assert.equal(list.status, 200);
    assert.deepEqual(await list.json(), { items: [], next: null });
    assert.equal(list.headers.get("access-control-allow-origin"), origin);
    assert.equal(
      (
        await fetch(server.base + "/api/unknown", {
          headers: { Origin: "https://evil.example" },
        })
      ).status,
      403,
    );
    const options = await fetch(server.base + "/api/unknown", {
      method: "OPTIONS",
      headers: { Origin: origin },
    });
    assert.equal(options.status, 204);
    assert.match(options.headers.get("access-control-allow-methods"), /PUT/);
  } finally {
    await close(server.server);
  }
});

test("Express preserves shared raw JSON and per-route limits while enforcing the Node byte ceiling", async () => {
  const server = await running();
  try {
    for (const [body, status, message] of [
      ["{", 400, /JSON/],
      ["a".repeat(24001), 400, /資料過大/],
      ["a".repeat(7_050_001), 413, /資料過大/],
    ]) {
      const response = await fetch(server.base + "/api/projects", {
        method: "POST",
        headers,
        body,
      });
      assert.equal(response.status, status);
      const result = await response.json();
      assert.match(result.error, message);
      assert.ok(!JSON.stringify(result).includes("stack"));
    }
    const wrongType = await fetch(server.base + "/api/projects", {
      method: "POST",
      headers: { ...headers, "Content-Type": "text/plain" },
      body: "{}",
    });
    assert.equal(wrongType.status, 415);
    const chunked = await rawRequest(
      server.base,
      "/api/projects",
      {
        method: "POST",
        headers: { ...headers, "Transfer-Encoding": "chunked" },
      },
      [Buffer.alloc(4_000_000, 97), Buffer.alloc(3_050_001, 97)],
    );
    assert.equal(chunked.status, 413);
    assert.match(JSON.parse(chunked.text).error, /資料過大/);
  } finally {
    await close(server.server);
  }
});

test("Express retains canonical PUBLIC_URL despite Host and forwarded headers and hides unexpected errors", async () => {
  let reads = 0;
  const server = await running({
    publicUrl: "https://atlas.example",
    env: env({
      DB: {
        prepare() {
          reads++;
          throw new Error("database password/private-path must not leak");
        },
      },
    }),
  });
  try {
    const response = await fetch(server.base + "/api/projects", {
      method: "POST",
      headers: {
        ...headers,
        Host: "localhost",
        Forwarded: "host=localhost;proto=http",
        "X-Forwarded-Host": "localhost",
        "X-Forwarded-Proto": "http",
      },
      body: JSON.stringify({ name: "不可略過正式網站驗證", lat: 24, lng: 121 }),
    });
    assert.equal(response.status, 403);
    assert.equal(reads, 0);
    const absolute = await rawRequest(
      server.base,
      "http://localhost/api/projects",
      { method: "POST", headers },
      [
        Buffer.from(
          JSON.stringify({ name: "不能偽造本機origin", lat: 24, lng: 121 }),
        ),
      ],
    );
    assert.equal(absolute.status, 403);
    assert.equal(reads, 0);
    const broken = await fetch(server.base + "/api/projects");
    assert.equal(broken.status, 503);
    assert.ok(
      !JSON.stringify(await broken.json()).includes("database password"),
    );
  } finally {
    await close(server.server);
  }
});

test("Express rejects a declared oversized body before the client uploads it", async () => {
  const server = await running();
  let request, timer;
  try {
    const result = new Promise((resolve, reject) => {
      request = http.request(
        server.base + "/api/projects",
        {
          method: "POST",
          headers: { ...headers, "Content-Length": "7050001" },
        },
        (response) => {
          const chunks = [];
          response.on("data", (chunk) => chunks.push(chunk));
          response.on("end", () =>
            resolve({
              status: response.statusCode,
              text: Buffer.concat(chunks).toString("utf8"),
            }),
          );
        },
      );
      request.on("error", reject);
      request.flushHeaders();
    });
    const response = await Promise.race([
      result,
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("oversized request waited for an upload")),
          1000,
        );
      }),
    ]);
    assert.equal(response.status, 413);
    assert.match(JSON.parse(response.text).error, /資料過大/);
  } finally {
    clearTimeout(timer);
    request?.destroy();
    await close(server.server);
  }
});

test("Express static middleware serves only the configured dist with safe headers and rejects hidden, traversal and symlink paths", async () => {
  const directory = await mkdtemp(join(tmpdir(), "atlas-express-static-")),
    dist = join(directory, "dist");
  let server;
  try {
    await mkdir(dist);
    await writeFile(join(dist, "index.html"), "<h1>Atlas</h1>");
    await writeFile(join(dist, "app.js"), "window.atlas=true");
    await writeFile(join(dist, ".env"), "PRIVATE=true");
    await writeFile(join(directory, "secret.txt"), "PRIVATE=true");
    await symlink(join(directory, "secret.txt"), join(dist, "leak.txt"));
    server = await running({ staticDirectory: dist });
    const index = await fetch(server.base + "/");
    assert.equal(index.status, 200);
    assert.equal(await index.text(), "<h1>Atlas</h1>");
    assert.equal(index.headers.get("cache-control"), "no-cache");
    assert.equal(index.headers.get("x-content-type-options"), "nosniff");
    assert.equal(
      index.headers.get("referrer-policy"),
      "strict-origin-when-cross-origin",
    );
    const asset = await fetch(server.base + "/app.js");
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get("cache-control"), /max-age=3600/);
    assert.equal(asset.headers.get("x-powered-by"), null);
    for (const path of [
      "/.env",
      "/%2eenv",
      "/../secret.txt",
      "/%2e%2e/secret.txt",
      "/leak.txt",
      "/.git/config",
    ]) {
      const response = await rawRequest(server.base, path);
      assert.equal(response.status, 404, path);
      assert.ok(!response.text.includes("PRIVATE"));
    }
    assert.equal(
      (await fetch(server.base + "/app.js", { method: "HEAD" })).status,
      200,
    );
    assert.equal(
      (await fetch(server.base + "/app.js", { method: "POST", body: "x" }))
        .status,
      405,
    );
    const malformed = await fetch(server.base + "/%ZZ");
    assert.equal(malformed.status, 400);
    assert.equal(typeof (await malformed.json()).error, "string");
  } finally {
    if (server) await close(server.server);
    await rm(directory, { recursive: true, force: true });
  }
});

test("Express PDF bridge preserves Range and begins streaming before completion; client cancellation closes the source", async () => {
  let cancelled;
  const cancellation = new Promise((resolve) => {
    cancelled = resolve;
  });
  const calls = [];
  const server = await running({
    env: env({
      DB: {
        prepare() {
          return {
            bind() {
              return this;
            },
            async first() {
              return { url: "https://documents.example/report.pdf" };
            },
          };
        },
      },
      PUBLIC_FETCH: async (url, options) => {
        calls.push({ url, range: options.headers.get("Range") });
        if (options.headers.get("Range"))
          return new Response("%PDF-1.7", {
            status: 206,
            headers: {
              "Content-Type": "application/pdf",
              "Content-Length": "8",
              "Content-Range": "bytes 0-7/2000",
              "Accept-Ranges": "bytes",
            },
          });
        return new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(new TextEncoder().encode("%PDF-1.7"));
            },
            cancel() {
              cancelled();
            },
          }),
          { headers: { "Content-Type": "application/pdf" } },
        );
      },
    }),
  });
  try {
    const range = await fetch(server.base + "/api/events/example/pdf", {
      headers: { Range: "bytes=0-7" },
    });
    assert.equal(range.status, 206);
    assert.equal(range.headers.get("content-range"), "bytes 0-7/2000");
    assert.equal(range.headers.get("accept-ranges"), "bytes");
    assert.equal(await range.text(), "%PDF-1.7");
    const streamed = await fetch(server.base + "/api/events/example/pdf", {
        signal: AbortSignal.timeout(2000),
      }),
      reader = streamed.body.getReader();
    assert.equal(
      new TextDecoder().decode((await reader.read()).value),
      "%PDF-1.7",
    );
    await reader.cancel();
    await Promise.race([
      cancellation,
      new Promise((_, reject) =>
        setTimeout(
          () => reject(new Error("upstream stream was not cancelled")),
          1000,
        ),
      ),
    ]);
    assert.equal(calls[0].range, "bytes=0-7");
  } finally {
    await close(server.server);
  }
});

test("Express cancels a pending upstream PDF only when the client disconnects, not when request input ends", async () => {
  let began, cancelled, signal;
  const started = new Promise((resolve) => {
      began = resolve;
    }),
    cancellation = new Promise((resolve) => {
      cancelled = resolve;
    });
  const server = await running({
    env: env({
      DB: {
        prepare() {
          return {
            bind() {
              return this;
            },
            async first() {
              return { url: "https://documents.example/report.pdf" };
            },
          };
        },
      },
      PUBLIC_FETCH: async (_url, options) => {
        signal = options.signal;
        began();
        return new Promise((_, reject) =>
          signal.addEventListener(
            "abort",
            () => {
              cancelled();
              reject(signal.reason);
            },
            { once: true },
          ),
        );
      },
    }),
  });
  let client, timer;
  try {
    client = http.get(server.base + "/api/events/example/pdf");
    client.on("error", () => {});
    await started;
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(
      signal.aborted,
      false,
      "normal end of request headers must not abort a pending response",
    );
    client.destroy();
    await Promise.race([
      cancellation,
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("upstream fetch was not aborted")),
          1000,
        );
      }),
    ]);
    assert.equal(signal.aborted, true);
  } finally {
    clearTimeout(timer);
    client?.destroy();
    await close(server.server);
  }
});

test("standalone Express factory defaults to Node's safe transport even when PUBLIC_FETCH is undefined", async () => {
  let calls = 0;
  const original = globalThis.fetch;
  globalThis.fetch = async () => {
    calls++;
    return new Response("%PDF", {
      headers: { "Content-Type": "application/pdf" },
    });
  };
  let server;
  try {
    server = await running({
      env: env({
        PUBLIC_FETCH: undefined,
        DB: {
          prepare() {
            return {
              bind() {
                return this;
              },
              async first() {
                return { url: "https://198.51.100.1/report.pdf" };
              },
            };
          },
        },
      }),
    });
    const response = await rawRequest(server.base, "/api/events/e/pdf");
    assert.equal(
      calls,
      0,
      "factory must not fall back to unpinned global fetch",
    );
    assert.equal(response.status, 400);
  } finally {
    globalThis.fetch = original;
    if (server) await close(server.server);
  }
});

test("createAtlasServer keeps its public interface and closes its database on graceful HTTP shutdown", async () => {
  factory();
  const directory = await mkdtemp(join(tmpdir(), "atlas-express-life-"));
  let server;
  try {
    server = await runtime.createAtlasServer({
      dbPath: join(directory, "atlas.sqlite"),
      adminToken: "express-test-only",
      allowedOrigins: origin,
      publicUrl: "http://localhost",
      localDev: true,
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    assert.equal(
      (await fetch(`http://127.0.0.1:${server.address().port}/api/health`))
        .status,
      200,
    );
    const database = server.listeners("request")[0].locals.env.DB;
    await close(server);
    assert.equal(server.listening, false);
    await assert.rejects(
      database.prepare("SELECT 1").first(),
      /closed|not open/i,
    );
    const { openDatabase } = await import("../server/database.js"),
      reopened = await openDatabase(join(directory, "atlas.sqlite"));
    reopened.close();
  } finally {
    if (server?.listening) await close(server);
    await rm(directory, { recursive: true, force: true });
  }
});

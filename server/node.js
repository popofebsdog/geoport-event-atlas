import http from "node:http";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { openDatabase } from "./database.js";
import { publicFetch } from "./public-fetch.js";
import { createExpressApp } from "./express-app.js";
import { canonicalURL } from "./adapters/node-http.js";

export { createExpressApp };

const root = fileURLToPath(new URL("../", import.meta.url));

export async function createAtlasServer({
  dbPath = resolve(root, "data/atlas.sqlite"),
  adminToken = "",
  allowedOrigins = "http://localhost:5174,http://127.0.0.1:5174",
  publicUrl = "http://localhost:8787",
  localDev = false,
  turnstileSecret = "",
  turnstileHostnames = "",
  staticDirectory = resolve(root, "dist"),
} = {}) {
  const canonical = canonicalURL(publicUrl);
  const database = await openDatabase(dbPath);
  const env = {
    DB: database,
    PUBLIC_FETCH: publicFetch,
    ADMIN_TOKEN: adminToken,
    ALLOWED_ORIGINS: allowedOrigins,
    LOCAL_DEV:
      localDev && process.env.NODE_ENV !== "production" ? "true" : "false",
    TURNSTILE_SECRET: turnstileSecret,
    TURNSTILE_HOSTNAMES: turnstileHostnames,
  };
  let app;
  try {
    app = createExpressApp({ env, publicUrl: canonical.href, staticDirectory });
  } catch (error) {
    database.close();
    throw error;
  }
  const server = http.createServer(app);
  server.requestTimeout = 60000;
  server.headersTimeout = 15000;
  server.on("close", () => database.close());
  return server;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const port = Number(process.env.PORT || 8787),
    host = process.env.HOST || "127.0.0.1";
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("PORT 必須為有效連接埠");
  if (!process.env.ADMIN_TOKEN) throw new Error("請在 .env 設定 ADMIN_TOKEN");
  if (
    process.env.NODE_ENV === "production" &&
    !process.env.PUBLIC_URL?.startsWith("https://")
  )
    throw new Error("正式環境需設定 HTTPS PUBLIC_URL");
  const server = await createAtlasServer({
    dbPath: resolve(process.env.DB_PATH || resolve(root, "data/atlas.sqlite")),
    adminToken: process.env.ADMIN_TOKEN,
    allowedOrigins:
      process.env.ALLOWED_ORIGINS ||
      "http://localhost:5174,http://127.0.0.1:5174",
    publicUrl: process.env.PUBLIC_URL || `http://localhost:${port}`,
    localDev: process.env.LOCAL_DEV === "true",
    turnstileSecret: process.env.TURNSTILE_SECRET,
    turnstileHostnames: process.env.TURNSTILE_HOSTNAMES,
  });
  server.listen(port, host, () =>
    console.log(`GeoPORT Node.js server: http://${host}:${port}`),
  );
  for (const signal of ["SIGINT", "SIGTERM"])
    process.once(signal, () => server.close(() => process.exit(0)));
}

import express from "express";
import { realpath } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createContext, requestPolicy } from "./middleware/context.js";
import { createApiRouter } from "./routes/express.js";
import { publicFetch } from "./public-fetch.js";
import {
  canonicalURL,
  requestAbortSignal,
  toWebRequest,
  sendWebResponse,
} from "./adapters/node-http.js";

const defaultStaticDirectory = fileURLToPath(
  new URL("../dist", import.meta.url),
);
export function createExpressApp({
  env: providedEnv = {},
  publicUrl = "http://localhost:8787",
  staticDirectory = defaultStaticDirectory,
} = {}) {
  const env = {
    ...providedEnv,
    PUBLIC_FETCH: providedEnv.PUBLIC_FETCH ?? publicFetch,
  };
  const canonical = canonicalURL(publicUrl),
    app = express(),
    base = resolve(staticDirectory);
  app.disable("x-powered-by");
  app.disable("trust proxy");
  app.enable("case sensitive routing");
  app.enable("strict routing");
  app.locals.env = env;

  app.use((request, _response, next) => {
    const url = new URL(request.url, "http://request.invalid");
    // Keep Express's absolute-form prefix intact while normalizing its path.
    const prefix =
      request.url.match(/^[A-Za-z][A-Za-z0-9+.-]*:\/\/[^/?#]*/)?.[0] ?? "";
    request.url = prefix + url.pathname + url.search;
    next();
  });

  app.use(
    "/api",
    async (request, response, next) => {
      const signal = requestAbortSignal(request, response);
      response.locals.requestSignal = signal;
      const context = createContext(
        toWebRequest(request, canonical, signal, false),
        env,
      );
      response.locals.context = context;
      const rejected = await requestPolicy(context);
      if (rejected) await sendWebResponse(rejected, request, response);
      else if (Number(request.headers["content-length"]) > 7_050_000)
        next(
          Object.assign(new Error("資料過大"), { type: "entity.too.large" }),
        );
      else next();
    },
    express.raw({ type: () => true, limit: 7_050_000, inflate: false }),
  );
  app.use("/api", createApiRouter(env, canonical));

  app.use(async (request, response, next) => {
    if (!["GET", "HEAD"].includes(request.method)) {
      response.status(405).end();
      return;
    }
    const url = new URL(request.originalUrl, "http://request.invalid"),
      pathname = decodeURIComponent(url.pathname);
    if (pathname.split("/").some((part) => part.startsWith("."))) {
      response.status(404).end();
      return;
    }
    const filename = resolve(
      base,
      "." + (pathname === "/" ? "/index.html" : pathname),
    );
    if (!filename.startsWith(base + sep)) {
      response.status(404).end();
      return;
    }
    try {
      const [directory, file] = await Promise.all([
        realpath(base),
        realpath(filename),
      ]);
      if (!file.startsWith(directory + sep)) {
        response.status(404).end();
        return;
      }
    } catch (error) {
      if (["ENOENT", "ENOTDIR"].includes(error.code)) {
        response.status(404).end();
        return;
      }
      throw error;
    }
    if (pathname === "/") request.url = "/index.html" + url.search;
    next();
  });
  app.use(
    express.static(base, {
      dotfiles: "deny",
      index: false,
      redirect: false,
      setHeaders(response, filename) {
        response.setHeader("X-Content-Type-Options", "nosniff");
        response.setHeader(
          "Referrer-Policy",
          "strict-origin-when-cross-origin",
        );
        response.setHeader(
          "Cache-Control",
          filename.endsWith("index.html") ? "no-cache" : "public,max-age=3600",
        );
      },
    }),
  );
  app.use((_request, response) => response.status(404).end("找不到頁面"));
  app.use(async (error, request, response, _next) => {
    if (response.destroyed) return;
    if (response.headersSent) {
      response.destroy();
      return;
    }
    const status =
      error.type === "entity.too.large"
        ? 413
        : error instanceof URIError
          ? 400
          : error.type === "encoding.unsupported"
            ? 415
            : 503;
    const message =
      status === 413
        ? "資料過大"
        : status === 400
          ? "網址格式錯誤"
          : status === 415
            ? "不支援此資料編碼"
            : "服務暫時無法處理，請稍後重試";
    if (request.complete) response.setHeader("Connection", "close");
    const context = response.locals.context;
    if (context)
      await sendWebResponse(
        context.json({ error: message }, status),
        request,
        response,
      );
    else
      response
        .status(status)
        .set({
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        })
        .json({ error: message });
    request.resume();
  });
  return app;
}

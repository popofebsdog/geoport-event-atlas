import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export function canonicalURL(publicUrl) {
  const url = new URL(publicUrl);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw new Error("PUBLIC_URL 必須是網站的 HTTP／HTTPS 網址");
  return url;
}

export function requestAbortSignal(request, response) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const cleanup = () => {
    request.off("aborted", abort);
    response.off("close", closed);
    response.off("finish", cleanup);
  };
  const closed = () => {
    if (!response.writableFinished) abort();
    cleanup();
  };
  request.once("aborted", abort);
  response.once("close", closed);
  response.once("finish", cleanup);
  if (request.aborted || response.destroyed) abort();
  return controller.signal;
}

export function toWebRequest(request, canonical, signal, includeBody = true) {
  // Preserve only the incoming path and query; Host and forwarding headers never choose the origin.
  const incoming = new URL(request.originalUrl, "http://request.invalid"),
    url = new URL(canonical);
  url.pathname = incoming.pathname;
  url.search = incoming.search;
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers))
    if (value !== undefined)
      headers.set(name, Array.isArray(value) ? value.join(", ") : value);
  const init = { method: request.method, headers, signal };
  if (includeBody && !["GET", "HEAD"].includes(request.method))
    init.body = request.body ?? Buffer.alloc(0);
  return new Request(url, init);
}

export async function sendWebResponse(result, request, response) {
  if (response.destroyed || response.writableEnded) {
    await result.body?.cancel();
    return;
  }
  response.writeHead(result.status, Object.fromEntries(result.headers));
  if (request.method === "HEAD" || !result.body) {
    await result.body?.cancel();
    response.end();
    return;
  }
  try {
    await pipeline(Readable.fromWeb(result.body), response);
  } catch (error) {
    // The pipeline also cancels the Web stream when the client disconnects.
    if (!response.destroyed && !request.aborted) throw error;
  }
}

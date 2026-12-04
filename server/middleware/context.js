import { InputError } from "../validation.js";
import { MediaError } from "../remote-media.js";
import { GeologyError } from "../geology.js";

export class HttpError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
export function createContext(request, env, params = {}) {
  const origin = request.headers.get("Origin");
  const allowed = (env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((value) => value.trim());
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    Vary: "Origin",
  };
  if (allowed.includes(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return {
    request,
    env,
    params,
    url: new URL(request.url),
    headers,
    origin,
    allowed,
    json: (data, status = 200) =>
      new Response(JSON.stringify(data), { status, headers }),
  };
}
export function requestPolicy(context) {
  const { origin, allowed, request, json, headers } = context;
  if (origin && !allowed.includes(origin))
    return json({ error: "此網站來源未獲允許" }, 403);
  if (request.method === "OPTIONS")
    return new Response(null, {
      status: 204,
      headers: {
        ...headers,
        "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type,Authorization,Range",
      },
    });
  return null;
}
export async function runController(context, handler) {
  try {
    return await handler(context);
  } catch (error) {
    if (
      error instanceof HttpError ||
      error instanceof MediaError ||
      error instanceof GeologyError
    )
      return context.json({ error: error.message }, error.status);
    if (error instanceof InputError)
      return context.json({ error: error.message }, 400);
    console.error("API failure:", error.name);
    return context.json(
      { error: "服務暫時無法處理，請稍後重試（可能已達免費額度）" },
      503,
    );
  }
}

import { HttpError } from "./context.js";
export function requireAdmin({ request, env }) {
  if (
    !env.ADMIN_TOKEN ||
    request.headers.get("Authorization") !== `Bearer ${env.ADMIN_TOKEN}`
  )
    throw new HttpError("需要管理員權限", 403);
}
export function requireSubmissionOrigin({ origin, allowed }) {
  if (!origin || !allowed.includes(origin))
    throw new HttpError("投稿必須透過平台進行", 403);
}
export async function requireChallenge(token, { request, env, url }) {
  const local = ["localhost", "127.0.0.1"].includes(url.hostname);
  if (local && env.LOCAL_DEV === "true") return;
  if (!env.TURNSTILE_SECRET || typeof token !== "string" || token.length > 2048)
    throw new HttpError("驗證未完成或已過期，請重新驗證", 403);
  const response = await fetch(
    "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    {
      method: "POST",
      body: new URLSearchParams({
        secret: env.TURNSTILE_SECRET,
        response: token,
        remoteip: request.headers.get("CF-Connecting-IP") || "",
      }),
      signal: AbortSignal.timeout(10000),
    },
  );
  const result = await response.json();
  if (
    !result.success ||
    !(env.TURNSTILE_HOSTNAMES || "")
      .split(",")
      .map((value) => value.trim())
      .includes(result.hostname)
  )
    throw new HttpError("驗證未完成或已過期，請重新驗證", 403);
}

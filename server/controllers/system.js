import { requireAdmin } from "../middleware/auth.js";
import { geologyLegend } from "../geology.js";
export async function health({ json }) {
  return json({ ok: true });
}
export async function verify(context) {
  requireAdmin(context);
  return context.json({ ok: true });
}
export async function legend({ json, url, env }) {
  return json(await geologyLegend(url.searchParams, env.PUBLIC_FETCH));
}

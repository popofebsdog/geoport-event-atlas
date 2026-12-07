import { inspectMedia, pdfResponse, MediaError } from "../remote-media.js";
import { findDocument, findPhoto } from "../services/media.js";
export async function inspect(context) {
  const record = await findDocument(context.env.DB, context.params.id);
  if (!record) return context.json({ error: "事件不存在" }, 404);
  try {
    return context.json(
      await inspectMedia(
        record.url,
        context.url.hostname,
        context.env.PUBLIC_FETCH,
      ),
    );
  } catch (error) {
    if (error instanceof MediaError) throw error;
    return context.json({ kind: "web", verified: false });
  }
}
export async function pdf(context) {
  const record = await findDocument(context.env.DB, context.params.id);
  if (!record) return context.json({ error: "事件不存在" }, 404);
  return pdfResponse(
    record.url,
    context.request,
    context.headers,
    context.env.PUBLIC_FETCH,
  );
}
export async function photo(context) {
  const row = await findPhoto(context.env.DB, context.params.id);
  if (!row) return context.json({ error: "照片不存在" }, 404);
  return new Response(new Uint8Array(row.data), {
    headers: {
      ...context.headers,
      "Content-Type": row.mime,
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}

import { InputError } from "../validation.js";
import { HttpError } from "./context.js";
export async function readJSON(request, limit) {
  if (!request.headers.get("content-type")?.includes("application/json"))
    throw new HttpError("需使用 JSON", 415);
  const reader = request.body?.getReader();
  if (!reader) throw new InputError("缺少資料");
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new InputError("資料過大");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  let body;
  try {
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new InputError("JSON 格式錯誤");
  }
  if (!body || typeof body !== "object") throw new InputError("資料格式錯誤");
  return body;
}
export function pageOffset(url) {
  const value = Number(url.searchParams.get("offset") || 0);
  if (!Number.isSafeInteger(value) || value < 0 || value > 100000)
    throw new InputError("分頁參數錯誤");
  return value;
}

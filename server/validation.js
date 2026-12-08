import { EVENT_TYPES, RECORD_KINDS, recordKind } from "../shared/records.js";
export class InputError extends Error {}
export function validateSubmissionId(value) {
  if (typeof value !== "string" || !/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(value))
    throw new InputError("保存識別無效，請重新開啟表單");
  return value.toLowerCase();
}
export function text(value, label, max, optional = false) {
  if (
    typeof value !== "string" ||
    (!optional && !value.trim()) ||
    value.length > max
  )
    throw new InputError(`${label}不正確（最多 ${max} 字）`);
  return value.trim();
}
export function validateProject(body) {
  const name = text(body.name, "地區名稱", 100);
  const { lat, lng } = body;
  if (
    typeof lat !== "number" ||
    !Number.isFinite(lat) ||
    Math.abs(lat) > 90 ||
    typeof lng !== "number" ||
    !Number.isFinite(lng) ||
    Math.abs(lng) > 180
  )
    throw new InputError("座標超出有效範圍");
  const kind = body.kind ?? "area";
  if (!["area", "rainfall_station"].includes(kind))
    throw new InputError("地點類型無效");
  return { name, lat, lng, kind };
}
export function validateEvent(body, existing) {
  const title = text(body.title, "事件名稱", 160);
  const description = text(body.description, "事件敘述", 5000, true);
  const media_description = text(
    Object.hasOwn(body, "media_description")
      ? body.media_description
      : (existing?.media_description ?? ""),
    "匯入內容補充說明",
    5000,
    true,
  );
  const category = body.category ?? "other";
  if (typeof category !== "string" || !Object.hasOwn(EVENT_TYPES, category))
    throw new InputError("事件類型無效");
  const source = text(body.source ?? "", "資料來源", 200, true);
  const url = text(body.url ?? "", "網頁網址", 2048, true);
  let parsed;
  try {
    if (url) parsed = new URL(url);
  } catch {
    throw new InputError("請輸入完整 HTTP 或 HTTPS 網址");
  }
  if (
    parsed &&
    (!["http:", "https:"].includes(parsed.protocol) ||
      parsed.username ||
      parsed.password)
  )
    throw new InputError("請使用不含帳密的 HTTP 或 HTTPS 網址");
  const record_kind = Object.hasOwn(body, "record_kind")
    ? body.record_kind
    : existing
      ? recordKind(existing)
      : recordKind(body);
  if (
    typeof record_kind !== "string" ||
    !Object.hasOwn(RECORD_KINDS, record_kind)
  )
    throw new InputError("資料分類無效");
  const date_precision = Object.hasOwn(body, "date_precision")
    ? body.date_precision
    : (existing?.date_precision ?? "datetime");
  if (!["datetime", "date", "none"].includes(date_precision))
    throw new InputError("日期精度無效");
  if (
    Object.hasOwn(body, "date_precision") &&
    !Object.hasOwn(body, "occurred_at")
  )
    throw new InputError("變更日期精度時需同時提供日期");
  const rawTime = Object.hasOwn(body, "occurred_at")
    ? body.occurred_at
    : existing?.date_precision === "none"
      ? null
      : existing?.occurred_at;
  let time;
  if (date_precision === "none") {
    if (rawTime !== null) throw new InputError("無日期紀錄的日期需為 null");
    time = null;
  } else time = text(rawTime, "日期", 40);
  const { lat = null, lng = null } = body;
  if ("lat" in body !== "lng" in body)
    throw new InputError("事件座標需同時填寫經緯度");
  if (
    date_precision === "date" &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(time) ||
      !Number.isFinite(Date.parse(time + "T00:00:00Z")) ||
      new Date(time + "T00:00:00Z").toISOString().slice(0, 10) !== time)
  )
    throw new InputError("紀錄日期無效");
  if (
    !(
      (lat === null && lng === null) ||
      (typeof lat === "number" &&
        Number.isFinite(lat) &&
        Math.abs(lat) <= 90 &&
        typeof lng === "number" &&
        Number.isFinite(lng) &&
        Math.abs(lng) <= 180)
    )
  )
    throw new InputError("事件座標需同時填寫有效的經緯度");
  if (
    date_precision === "datetime" &&
    (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(time) ||
      !Number.isFinite(Date.parse(time)) ||
      new Date(time).toISOString().slice(0, 19) !== time.slice(0, 19))
  )
    throw new InputError("事件時間無效");
  return {
    title,
    description,
    media_description,
    category,
    record_kind,
    date_precision,
    source,
    lat,
    lng,
    url: parsed?.href || "",
    occurred_at:
      date_precision === "datetime" ? new Date(time).toISOString() : time,
  };
}

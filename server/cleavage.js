import { InputError } from "./validation.js";
import { GeologyError } from "./geology.js";

const ENDPOINT = "https://www.geologycloud.tw/api/v1/zh-tw/Discontinuity";
const NAME = "劈理（葉理）位態";
const LIMIT = 1024 * 1024;
const invalidSource = () => new GeologyError("劈理來源資料格式異常，請稍後重試。");

function queryBounds(searchParams) {
  const keys = ["west", "south", "east", "north"];
  if (!(searchParams instanceof URLSearchParams) || [...searchParams.keys()].some(key => !keys.includes(key)))
    throw new InputError("請提供有效的劈理查詢範圍。");
  const values = keys.map(key => {
    const entries = searchParams.getAll(key), raw = entries[0];
    if (entries.length !== 1 || !/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw ?? "") || !Number.isFinite(Number(raw)))
      throw new InputError("請提供有效的劈理查詢範圍。");
    return Number(raw);
  });
  const [west, south, east, north] = values;
  if (west < -180 || east > 180 || south < -90 || north > 90 || west >= east || south >= north)
    throw new InputError("劈理查詢範圍超出有效座標。");
  if (east - west > 1 || north - south > 1)
    throw new InputError("請放大地圖後查詢劈理；單次範圍不可超過經緯各一度。");
  return values;
}

function featuresFrom(payload, bounds) {
  if (payload?.type !== "FeatureCollection" || !Array.isArray(payload.features) || payload.features.length > 4096)
    throw invalidSource();
  const features = [], seen = new Set(), [west, south, east, north] = bounds;
  for (const feature of payload.features) {
    const properties = feature?.properties;
    if (feature?.type !== "Feature" || !properties || typeof properties.Code !== "string" || !/^[A-Z]\d{3}$/.test(properties.Code))
      throw invalidSource();
    // Official Code defines the feature type; Note varies between map sheets and
    // is untrusted descriptive text. Never use it for classification or output.
    if (properties.Code !== "D303") continue;
    const point = feature.geometry?.coordinates, direction = properties.Direct, angle = properties.Angle;
    if (feature.geometry?.type !== "Point" || !Array.isArray(point) || point.length !== 2 ||
      !point.every(Number.isFinite) || point[0] < -180 || point[0] > 180 || point[1] < -90 || point[1] > 90 ||
      !Number.isFinite(direction) || direction < 0 || direction > 360 || !Number.isFinite(angle) || angle < 0 || angle > 90)
      throw invalidSource();
    if (point[0] < west || point[0] > east || point[1] < south || point[1] > north) continue;
    const id = `D303:${point[0]},${point[1]}:${direction}:${angle}`;
    if (seen.has(id)) continue;
    seen.add(id);
    features.push({ type: "Feature", id, geometry: { type: "Point", coordinates: [...point] },
      properties: { code: "D303", name: NAME, direction, angle } });
  }
  return features;
}

export async function cleavageFeatures(searchParams, transport = fetch) {
  const bounds = queryBounds(searchParams);
  const url = new URL(ENDPOINT);
  url.search = new URLSearchParams({ bbox: bounds.join(","), t: ".json" }).toString();
  const controller = new AbortController();
  let reader, timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reader?.cancel().catch(() => {});
      reject(new GeologyError("劈理來源回應逾時，請稍後重試。", 504));
    }, 10000);
  });
  async function load() {
    const response = await transport(url.href, { method: "GET", redirect: "manual", signal: controller.signal,
      headers: { Accept: "application/geo+json, application/json", "Accept-Encoding": "identity" } });
    if (!response.ok || response.redirected || !/^application\/(?:geo\+)?json\b/i.test(response.headers.get("content-type") || "")) {
      await response.body?.cancel();
      throw new GeologyError("劈理來源暫時無法使用。");
    }
    if (Number(response.headers.get("content-length")) > LIMIT) {
      await response.body?.cancel();
      throw new GeologyError("劈理來源資料超過讀取上限，請縮小地圖範圍。");
    }
    reader = response.body?.getReader();
    if (!reader) throw invalidSource();
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let bytes = 0, json = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > LIMIT) {
        await reader.cancel();
        throw new GeologyError("劈理來源資料超過讀取上限，請縮小地圖範圍。");
      }
      json += decoder.decode(value, { stream: true });
    }
    json += decoder.decode();
    return { type: "FeatureCollection", features: featuresFrom(JSON.parse(json), bounds), sourceUrl: ENDPOINT,
      sourceLabel: "地質雲｜劈理（葉理）位態", scale: "官方未提供比例尺",
      coverageNote: "僅顯示官方 D303 劈理資料；空白不代表無劈理。",
      directionNote: "Direct 與 Angle 為來源原始角度值，未推定走向或傾向。" };
  }
  try {
    return await Promise.race([load(), timeout]);
  } catch (error) {
    if (error instanceof GeologyError) throw error;
    throw invalidSource();
  } finally {
    clearTimeout(timer);
    controller.abort();
    if (reader) {
      reader.cancel().catch(() => {});
      try { reader.releaseLock(); } catch {}
    }
  }
}

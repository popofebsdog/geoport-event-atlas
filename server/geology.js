import { DOMParser } from "@xmldom/xmldom";
import proj4 from "proj4";
import { InputError } from "./validation.js";

const ENDPOINT =
  "https://geomap.gsmma.gov.tw/gwh/gsb97-1/legend_new/legend_get_pg.cfm";
const SWATCH =
  "https://geomap.gsmma.gov.tw/gwh/gsb97-1/legend_new/legend_cache/ALL%E5%9C%B0%E5%B1%A4/";
const SOURCE = "https://geomap.gsmma.gov.tw/gsb108-1/list_service.cfm";
const TWD97 =
  "+proj=tmerc +lat_0=0 +lon_0=121 +k=0.9999 +x_0=250000 +y_0=0 +ellps=GRS80 +units=m +no_defs";
const LIMIT = 512 * 1024;
export class GeologyError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.name = "GeologyError";
    this.status = status;
  }
}
const clean = (value) => value.replace(/\s+/g, " ").trim();
function parseLegend(html) {
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(html))
    throw new GeologyError("地質圖例格式不受支援。");
  const doc = new DOMParser({ onError: () => {} }).parseFromString(
    html,
    "text/html",
  );
  const nodes = Array.from(doc.getElementsByTagName("*"));
  const heading = nodes.findIndex(
    (node) => clean(node.textContent) === "五萬分之一地層圖例說明",
  );
  if (heading < 0) throw new GeologyError("來源未提供五萬分之一地層圖例。");
  let table;
  for (let i = heading + 1; i < nodes.length; i++) {
    if (clean(nodes[i].textContent) === "二十五萬分之一地層圖例說明") break;
    if (nodes[i].tagName.toLowerCase() === "table") {
      table = nodes[i];
      break;
    }
  }
  if (!table) throw new GeologyError("來源未提供五萬分之一地層圖例。");
  if (
    Array.from(table.getElementsByTagName("*")).some((node) =>
      ["script", "iframe", "object", "embed", "style", "svg", "math"].includes(
        node.tagName.toLowerCase(),
      ),
    )
  )
    throw new GeologyError("地質圖例含有不支援的內容。");
  const items = [],
    seen = new Set();
  for (const row of Array.from(table.getElementsByTagName("tr"))) {
    if (!row.getElementsByTagName("img").length) continue;
    const cells = row.getElementsByTagName("td");
    if (cells.length !== 2) throw new GeologyError("地質圖例欄位格式異常。");
    const caption = cells[1];
    // Keep the official line break as a boundary between unit and geological age.
    const parts = [""];
    function text(node) {
      for (const child of Array.from(node.childNodes)) {
        if (child.nodeType === 3) parts[parts.length - 1] += child.nodeValue;
        else if (child.nodeType === 1) {
          if (child.tagName.toLowerCase() === "br") parts.push("");
          else text(child);
        }
      }
    }
    text(caption);
    const [unit, ...ages] = parts
        .map(clean)
        .filter(Boolean),
      match = clean(unit).match(/^(.+?)\s*\(([A-Za-z0-9_-]{1,24})\)$/);
    if (!match) throw new GeologyError("地質圖例地層代碼格式異常。");
    const name = clean(match[1]),
      code = match[2],
      age = clean(ages.join(" "));
    if (name.length > 160 || age.length > 200)
      throw new GeologyError("地質圖例欄位過長。");
    const key = JSON.stringify([name, code, age]);
    if (!seen.has(key)) {
      items.push({ name, code, age, imageUrl: SWATCH + code + ".png" });
      seen.add(key);
    }
    if (items.length > 256) throw new GeologyError("地質圖例筆數超過上限。");
  }
  return items;
}
export async function geologyLegend(searchParams, transport = fetch) {
  const keys = ["west", "south", "east", "north"];
  if (
    !(searchParams instanceof URLSearchParams) ||
    Array.from(searchParams.keys()).some((key) => !keys.includes(key))
  )
    throw new InputError("請提供有效的地圖範圍。");
  const values = keys.map((key) => {
    const entries = searchParams.getAll(key),
      raw = entries[0];
    if (entries.length !== 1 || !raw?.trim() || !Number.isFinite(Number(raw)))
      throw new InputError("請提供有效的地圖範圍。");
    return Number(raw);
  });
  let [west, south, east, north] = values;
  if (
    west < -180 ||
    east > 180 ||
    south < -90 ||
    north > 90 ||
    west >= east ||
    south >= north
  )
    throw new InputError("地圖範圍超出有效座標。");
  const result = { items: [], sourceUrl: SOURCE, scale: "1:50,000" };
  west = Math.max(117, west);
  east = Math.min(123, east);
  south = Math.max(21, south);
  north = Math.min(27, north);
  if (west >= east || south >= north) return result;
  const corners = [
    [west, south],
    [east, south],
    [west, north],
    [east, north],
  ].map((point) => proj4("EPSG:4326", TWD97, point));
  const url = new URL(ENDPOINT);
  url.search = new URLSearchParams({
    size: "中",
    SCALE: "0050k",
    minx: Math.floor(Math.min(...corners.map((p) => p[0]))),
    miny: Math.floor(Math.min(...corners.map((p) => p[1]))),
    maxx: Math.ceil(Math.max(...corners.map((p) => p[0]))),
    maxy: Math.ceil(Math.max(...corners.map((p) => p[1]))),
  }).toString();
  const controller = new AbortController();
  let reader, timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reader?.cancel().catch(() => {});
      reject(new GeologyError("地質圖例來源回應逾時，請稍後重試。", 504));
    }, 10000);
  });
  async function load() {
    const response = await transport(url.href, {
      method: "GET",
      redirect: "manual",
      signal: controller.signal,
      headers: { Accept: "text/html", "Accept-Encoding": "identity" },
    });
    if (
      !response.ok ||
      response.redirected ||
      !/^text\/html\b/i.test(response.headers.get("content-type") || "")
    ) {
      await response.body?.cancel();
      throw new GeologyError("地質圖例來源暫時無法使用。");
    }
    if (Number(response.headers.get("content-length")) > LIMIT) {
      await response.body?.cancel();
      throw new GeologyError("地質圖例超過讀取上限。");
    }
    reader = response.body?.getReader();
    if (!reader) throw new GeologyError("地質圖例來源未回傳內容。");
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let size = 0,
      html = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > LIMIT) {
        await reader.cancel();
        throw new GeologyError("地質圖例超過讀取上限。");
      }
      html += decoder.decode(value, { stream: true });
    }
    html += decoder.decode();
    return { ...result, items: parseLegend(html) };
  }
  try {
    return await Promise.race([load(), timeout]);
  } catch (error) {
    if (error instanceof GeologyError) throw error;
    throw new GeologyError("地質圖例來源暫時無法使用。");
  } finally {
    clearTimeout(timer);
    controller.abort();
    if (reader) {
      reader.cancel().catch(() => {});
      try {
        reader.releaseLock();
      } catch {}
    }
  }
}

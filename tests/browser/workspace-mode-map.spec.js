import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { enterEditMode, goGuide } from "./support/records.js";
import { waitForTerrain } from "./support/terrain.js";

const image = await readFile(new URL("../fixtures/terrain-dem-fixture.png", import.meta.url));
const project = { id: "mode-map", name: "地圖工作模式驗收", lat: 24.67, lng: 121.4 };
const event = { id: "mode-event", project_id: project.id, title: "導覽事件", record_kind: "event", occurred_at: "2026-12-01T01:00:00Z", category: "other", lat: 24.671, lng: 121.401, photos: [] };
const features = [
  { id: "point", name: "唯讀測點", geometry: { type: "Point", coordinates: [121.397, 24.669] } },
  { id: "line", name: "唯讀路線", geometry: { type: "LineString", coordinates: [[121.399, 24.67], [121.401, 24.672]] } },
  { id: "area", name: "唯讀範圍", geometry: { type: "Polygon", coordinates: [[[121.402, 24.668], [121.405, 24.668], [121.405, 24.671], [121.402, 24.668]], [[121.403, 24.6685], [121.404, 24.6685], [121.404, 24.669], [121.403, 24.6685]]] } },
].map((feature) => ({ ...feature, project_id: project.id, event_id: null, description: "導覽可見的原始標註", style: {} }));

async function app(page) {
  const source = await (await page.request.get("/src/composables/useProjectMap.js")).text();
  const leaflet = source.match(/from ["']([^"']*\/leaflet\.js[^"']*)["']/)[1];
  await page.route("**/src/main.js*", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: `import modeLeaflet from '${leaflet}';const modeSetView=modeLeaflet.Map.prototype.setView;modeLeaflet.Map.prototype.setView=function(...args){const result=modeSetView.apply(this,args);if(this.getContainer().id==='map')window.modeMap=this;return result;};\n` + await response.text() });
  });
  const writes = [];
  await page.route("**/api/**", (route) => {
    const request = route.request(), path = new URL(request.url()).pathname;
    if (!["GET", "OPTIONS"].includes(request.method())) writes.push({ method: request.method(), path });
    return route.fulfill({ headers: { "Access-Control-Allow-Origin": "*" }, json: { items: path === "/api/projects" ? [project] : path.endsWith("/events") ? [event] : path.endsWith("/features") ? features : [], next: null } });
  });
  for (const pattern of ["**/services.arcgisonline.com/**", "**/tile.openstreetmap.org/**", "**/elevation-tiles-prod/**"])
    await page.route(pattern, (route) => route.fulfill({ contentType: "image/png", body: image }));
  await page.goto(`/#/projects/${project.id}`);
  await expect(page.getByRole("heading", { name: project.name, exact: true })).toBeVisible();
  return writes;
}
const modeButton = (page, name) => page.getByRole("group", { name: "專案模式", exact: true }).getByRole("button", { name, exact: true });
const create = (page) => page.getByRole("button", { name: "建立標註", exact: true });
async function annotations(page) {
  await page.getByRole("button", { name: "地圖圖層", exact: true }).click();
  await page.getByRole("tab", { name: "標註", exact: true }).click();
  return page.getByRole("checkbox", { name: "顯示標註圖層", exact: true });
}
async function mapSnapshot(page) {
  return page.evaluate(() => {
    const map = window.modeMap, geometries = [];
    map.eachLayer((layer) => { if (layer.feature?.id && ["point", "line", "area"].includes(layer.feature.id)) geometries.push({ id: layer.feature.id, geometry: layer.toGeoJSON().geometry }); });
    return { same: map === window.originalModeMap, zoom: map.getZoom(), crs: map.options.crs.code, geometries: geometries.sort((a, b) => a.id.localeCompare(b.id)) };
  });
}

test("guide annotation visibility remains read-only and mode changes preserve the real map, zoom, CRS and geometry", async ({ page }) => {
  const writes = await app(page);
  await expect(modeButton(page, "導覽模式")).toHaveAttribute("aria-pressed", "true");
  await expect(create(page)).toHaveCount(0);
  let toggle = await annotations(page);
  await toggle.check();
  await expect(page.locator(".annotation-layer")).toHaveCount(3);
  await page.getByRole("button", { name: "關閉圖層選單", exact: true }).click();
  await page.getByTitle("標註：唯讀測點", { exact: true }).click();
  await expect(page.getByRole("complementary", { name: "地圖標註管理", exact: true })).toBeHidden();
  await expect(create(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "畫線", exact: true })).toHaveCount(0);
  toggle = await annotations(page);
  await toggle.uncheck();
  await expect(page.locator(".annotation-layer")).toHaveCount(0);
  await toggle.check();
  await expect(page.locator(".annotation-layer")).toHaveCount(3);
  await page.getByRole("button", { name: "關閉圖層選單", exact: true }).click();
  const originalZoom = await page.evaluate(() => window.modeMap.getZoom());
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.modeMap.getZoom())).toBeCloseTo(originalZoom - 0.25, 4);
  await expect(page.locator("#map .leaflet-zoom-anim")).toHaveCount(0);
  await page.evaluate(() => { window.originalModeMap = window.modeMap; });
  const before = await mapSnapshot(page);
  expect(before.geometries).toEqual(features.map(({ id, geometry }) => ({ id, geometry })).sort((a, b) => a.id.localeCompare(b.id)));
  await enterEditMode(page);
  await expect(modeButton(page, "新增模式")).toHaveAttribute("aria-pressed", "true");
  await expect(create(page)).toBeVisible();
  expect(await mapSnapshot(page)).toEqual(before);
  await create(page).click();
  await expect(page.getByRole("complementary", { name: "地圖標註管理", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "畫線", exact: true })).toBeVisible();
  await goGuide(page);
  await expect(create(page)).toHaveCount(0);
  await expect(page.getByRole("complementary", { name: "地圖標註管理", exact: true })).toBeHidden();
  await expect(page.locator(".annotation-layer")).toHaveCount(3);
  expect(await mapSnapshot(page)).toEqual(before);
  expect(writes).toEqual([]);
});

test("edit point selection only highlights the history record while guide point selection commits its Reader", async ({ page }) => {
  await app(page);
  await enterEditMode(page);
  await page.getByTitle(`事件：${event.title}`, { exact: true }).click();
  await expect(page.locator(".history-rail").getByRole("article", { name: event.title, exact: true })).toHaveAttribute("aria-current", "step");
  await expect(page.getByRole("dialog", { name: "事件網頁閱讀區", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "返回導覽", exact: true })).toHaveCount(0);
  await goGuide(page);
  await page.getByTitle(`事件：${event.title}`, { exact: true }).click();
  const reader = page.getByRole("dialog", { name: "事件網頁閱讀區", exact: true });
  await expect(reader.locator("header h2")).toHaveText(event.title);
  await expect(reader).toHaveAttribute("aria-busy", "false");
});


test("a pending KML import locks the edit mode through parsing and its save dialog", async ({ page }) => {
  await page.addInitScript(() => {
    const text = File.prototype.text;
    File.prototype.text = async function (...args) {
      if (this.name === "held.kml") {
        window.importReadStarted = true;
        await new Promise((resolve) => { window.releaseImportRead = resolve; });
      }
      return text.apply(this, args);
    };
  });
  await app(page);
  await enterEditMode(page);
  await create(page).click();
  try {
    await page.getByLabel("匯入 KML 或 KMZ", { exact: true }).setInputFiles({
      name: "held.kml", mimeType: "application/vnd.google-earth.kml+xml",
      buffer: Buffer.from('<kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark><name>處理中的 KML</name><Point><coordinates>121.4,24.67</coordinates></Point></Placemark></Document></kml>'),
    });
    await expect.poll(() => page.evaluate(() => window.importReadStarted)).toBe(true);
    const guide = modeButton(page, "導覽模式");
    // Reproduce the old real UI race if switching remains possible. Once locked,
    // the disabled button itself is the expected browser-enforced result.
    if (await guide.isEnabled()) await guide.click();
    else await expect(guide).toBeDisabled();
    await page.evaluate(() => window.releaseImportRead());
    const dialog = page.getByRole("dialog", { name: "儲存地圖標註", exact: true });
    await expect(dialog).toBeVisible();
    await expect(modeButton(page, "新增模式")).toHaveAttribute("aria-pressed", "true");
    await expect(guide).toBeDisabled();
    await expect(dialog.getByLabel("標註名稱", { exact: true })).toHaveValue("處理中的 KML");
    await dialog.getByRole("button", { name: "取消", exact: true }).click();
    await expect(dialog).not.toBeVisible();
    await expect(guide).toBeEnabled();
    await goGuide(page);
  } finally {
    await page.evaluate(() => window.releaseImportRead?.());
  }
});

test("annotation action dialogs and pending writes keep mode switching locked", async ({ page }) => {
  await app(page);
  await enterEditMode(page);
  await create(page).click();
  await page.getByRole("button", { name: "刪除標註：唯讀測點", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "刪除地圖標註", exact: true });
  await expect(dialog).toBeVisible();
  await expect(modeButton(page, "導覽模式")).toBeDisabled();
  await dialog.getByLabel("管理員金鑰", { exact: true }).fill("local-development-only-not-for-production");
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route("**/api/features/point", async (route) => {
    await gate;
    await route.fulfill({ json: { ok: true } }).catch(() => {});
  });
  try {
    const request = page.waitForRequest("**/api/features/point");
    await dialog.getByRole("button", { name: "確認刪除", exact: true }).click();
    await request;
    await expect(modeButton(page, "導覽模式")).toBeDisabled();
    await expect(dialog.getByRole("button", { name: "處理中…", exact: true })).toBeDisabled();
    release();
    await expect(dialog).not.toBeVisible();
    await expect(modeButton(page, "導覽模式")).toBeEnabled();
    await expect(modeButton(page, "新增模式")).toHaveAttribute("aria-pressed", "true");
  } finally { release(); }
});

test("an invalid import releases the mode lock and keeps the error in edit mode", async ({ page }) => {
  await app(page);
  await enterEditMode(page);
  await create(page).click();
  await page.getByLabel("匯入 KML 或 KMZ", { exact: true }).setInputFiles({ name: "invalid.kml", mimeType: "application/vnd.google-earth.kml+xml", buffer: Buffer.from("<kml><Placemark>") });
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(modeButton(page, "導覽模式")).toBeEnabled();
  await expect(modeButton(page, "新增模式")).toHaveAttribute("aria-pressed", "true");
  await goGuide(page);
  await expect(create(page)).toHaveCount(0);
});

for (const action of ["switch mode", "close Reader"])
  test(`mobile ${action} preserves the geographic camera center as the map grows`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await app(page);
    await page.getByTitle(`事件：${event.title}`, { exact: true }).click();
    const reader = page.getByRole("dialog", { name: "事件網頁閱讀區", exact: true });
    await expect(reader.locator("header h2")).toHaveText(event.title);
    await expect(reader).toHaveAttribute("aria-busy", "false");
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const before = await page.evaluate(() => {
      window.originalModeMap = window.modeMap;
      return { center: window.modeMap.getCenter(), zoom: window.modeMap.getZoom(), crs: window.modeMap.options.crs.code };
    });
    if (action === "switch mode") await enterEditMode(page);
    else await reader.getByRole("button", { name: "關閉事件網頁", exact: true }).click();
    await expect(reader).toHaveCount(0);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const after = await page.evaluate((before) => ({
      same: window.modeMap === window.originalModeMap,
      zoom: window.modeMap.getZoom(), crs: window.modeMap.options.crs.code,
      error: window.modeMap.latLngToContainerPoint(before.center).distanceTo(window.modeMap.getSize().divideBy(2)),
    }), before);
    expect(after.same).toBe(true);
    expect(after.zoom).toBe(before.zoom);
    expect(after.crs).toBe(before.crs);
    expect(after.error).toBeLessThanOrEqual(1);
  });


test("3D to annotation management preserves the real 2D camera when its rail disappears", async ({ page }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 390, height: 844 });
  await app(page);
  await enterEditMode(page);
  await page.getByRole("button", { name: "地圖底圖", exact: true }).click();
  await page.getByRole("radio", { name: "3D地形", exact: true }).click();
  await waitForTerrain(page);
  const before = await page.evaluate(() => {
    window.originalModeMap = window.modeMap;
    return { center: window.modeMap.getCenter(), zoom: window.modeMap.getZoom() };
  });
  await create(page).click();
  await expect(page.locator(".maplibregl-canvas")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "畫線", exact: true })).toBeVisible();
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const after = await page.evaluate((before) => ({
    same: window.modeMap === window.originalModeMap,
    zoom: window.modeMap.getZoom(),
    error: window.modeMap.latLngToContainerPoint(before.center).distanceTo(window.modeMap.getSize().divideBy(2)),
  }), before);
  expect(after.same).toBe(true);
  expect(after.zoom).toBe(before.zoom);
  expect(after.error).toBeLessThanOrEqual(1);
});

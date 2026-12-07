import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { waitForTerrain, waitForTerrainIdle } from "./support/terrain.js";

const image = await readFile(new URL("../fixtures/terrain-dem-fixture.png", import.meta.url));
const project = { id: "point-selection", name: "共用地圖點選取", lat: 24.67, lng: 121.4 };
const records = ["共用事件甲", "共用事件乙"].map((title, index) => ({
  id: `shared-${index}`, project_id: project.id, title, record_kind: "event",
  occurred_at: `2026-12-0${index + 1}T01:00:00Z`, date_precision: "day",
  category: "other", lat: project.lat, lng: project.lng, photos: [], description: "共用位置仍保留各自紀錄。",
}));
async function app(page) {
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      json: { items: path === "/api/projects" ? [project] : path.endsWith("/events") ? records : [], next: null },
    });
  });
  for (const pattern of ["**/services.arcgisonline.com/**", "**/tile.openstreetmap.org/**", "**/elevation-tiles-prod/**"])
    await page.route(pattern, (route) => route.fulfill({ contentType: "image/png", body: image }));
  await page.goto(`/#/projects/${project.id}`);
  await expect(page.getByRole("heading", { name: project.name, exact: true })).toBeVisible();
}
async function observeTerrain(page) {
  const source = await (await page.request.get("/src/components/TerrainView.vue")).text();
  const path = source.match(/import\(["']([^"']*maplibre-gl\.js[^"']*)["']\)/)[1];
  await page.evaluate(async (path) => {
    const library = await import(path), original = library.Map.prototype.addControl;
    library.Map.prototype.addControl = function (...args) { window.selectionTerrain = this; return original.apply(this, args); };
  }, path);
}
const selectedRail = (page, title) => page.locator(".history-rail").getByRole("article", { name: title, exact: true });

for (const mode of ["2D", "3D"])
  test(`${mode} shared point directly reads the focused or first record without a popup and the rail selects its other member`, async ({ page }) => {
    test.setTimeout(60000);
    await app(page);
    if (mode === "3D") {
      await observeTerrain(page);
      await page.getByRole("button", { name: "地圖底圖", exact: true }).click();
      await page.getByRole("radio", { name: "3D地形", exact: true }).click();
      await waitForTerrain(page);
      await waitForTerrainIdle(page, "selectionTerrain");
    }
    const clickPoint = async () => {
      if (mode === "2D") {
        await page.getByTitle("事件群組：2 筆", { exact: true }).click();
        await expect(page.locator(".event-pin.shared")).toHaveText("2");
      } else {
        await expect.poll(() => page.evaluate(() => {
          const map = window.selectionTerrain, point = map.project([121.4, 24.67]);
          return [...new Set(map.queryRenderedFeatures(point, { layers: ["records"] }).map((feature) => feature.properties.id))].sort();
        })).toEqual(records.map((row) => row.id).sort());
        const point = await page.evaluate(() => {
          const pixel = window.selectionTerrain.project([121.4, 24.67]);
          return { x: pixel.x, y: pixel.y };
        });
        await page.locator(".maplibregl-canvas").click({ position: point });
      }
    };
    await clickPoint();
    await expect(page.locator(".leaflet-popup,.maplibregl-popup")).toHaveCount(0);
    const reader = page.getByRole("dialog", { name: "事件網頁閱讀區", exact: true });
    await expect(reader.locator("header h2")).toHaveText(records[0].title);
    await expect(reader).toHaveAttribute("aria-busy", "false");
    await expect(selectedRail(page, records[0].title)).toHaveAttribute("aria-current", "step");
    await page.locator(".history-rail").getByRole("button", { name: `閱讀紀錄：${records[1].title}`, exact: true }).click();
    await expect(reader.locator("header h2")).toHaveText(records[1].title);
    await expect(reader).toHaveAttribute("aria-busy", "false");
    await expect(selectedRail(page, records[1].title)).toHaveAttribute("aria-current", "step");
    await clickPoint();
    await expect(reader.locator("header h2")).toHaveText(records[1].title);
    await expect(page.locator(".leaflet-popup,.maplibregl-popup")).toHaveCount(0);
    await page.mouse.move(1000, 850);
    await expect(page.locator(".leaflet-tooltip.event-name-label")).toHaveCount(0);
    if (mode === "3D") {
      await expect(page.getByRole("button", { name: `選取3D紀錄：${records[0].title}`, exact: true })).toHaveCount(1);
      await expect(page.getByRole("button", { name: `選取3D紀錄：${records[1].title}`, exact: true })).toHaveCount(1);
    }
  });

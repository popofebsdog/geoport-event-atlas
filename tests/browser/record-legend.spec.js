import { test, expect } from "@playwright/test";
import {
  observeTerrain,
  waitForTerrain,
  waitForTerrainIdle,
  finishTerrainObservation,
} from "./support/terrain.js";
import { readFile } from "node:fs/promises";
import { RECORD_KINDS } from "../../shared/records.js";
import { recordVisual } from "../../src/lib/timeline.js";
import {
  readRecord,
  selectRecordKind,
  enterEditMode,
} from "./support/records.js";
test.beforeEach(({ page }) => observeTerrain(page));
test.afterEach(({ page }, testInfo) =>
  finishTerrainObservation(page, testInfo),
);

const image = await readFile(
  new URL("../fixtures/terrain-dem-fixture.png", import.meta.url),
);
const project = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "分類圖示驗收",
  lat: 24.67,
  lng: 121.4,
};
const records = Object.keys(RECORD_KINDS).map((record_kind, index) => ({
  id: `22222222-2222-4222-8222-22222222222${index}`,
  project_id: project.id,
  title: `圖示紀錄${index + 1}`,
  record_kind,
  category: "other",
  occurred_at: "2026-12-04T01:00:00Z",
  date_precision: "day",
  description: "",
  lat: 24.67 + index * 0.001,
  lng: 121.4 + index * 0.001,
  photos: [],
}));
async function app(page) {
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const items =
      path === "/api/projects"
        ? [project]
        : path.endsWith("/events")
          ? records
          : [];
    return route.fulfill({
      contentType: "application/json",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify({ items, next: null }),
    });
  });
  for (const pattern of [
    "**/services.arcgisonline.com/**",
    "**/tile.openstreetmap.org/**",
    "**/elevation-tiles-prod/**",
  ])
    await page.route(pattern, (route) =>
      route.fulfill({
        contentType: "image/png",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: image,
      }),
    );
  await page.goto(`/#/projects/${project.id}`);
  await expect(
    page.getByRole("tablist", { name: "資料分類", exact: true }),
  ).toBeVisible();
}
const tab = (page, kind) =>
  page.getByRole("tab", { name: RECORD_KINDS[kind], exact: true });
const hittable = (locator) =>
  locator.evaluate((node) => {
    const b = node.getBoundingClientRect();
    return (
      b.width > 0 &&
      b.height > 0 &&
      node.contains(
        document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2),
      )
    );
  });
async function icons(page, kinds = Object.keys(RECORD_KINDS)) {
  for (const kind of kinds) {
    const visual = recordVisual({ record_kind: kind }),
      icon = tab(page, kind).locator("svg.record-kind-icon");
    await expect(tab(page, kind)).toContainText(visual.label);
    await expect(icon).toBeVisible();
    await expect(icon).toHaveAttribute("data-shape", visual.shape);
    await expect(icon).toHaveAttribute("data-record-kind", kind);
    await expect(icon.locator("[fill]").first()).toHaveAttribute(
      "fill",
      visual.color,
    );
  }
  await expect(
    page
      .getByRole("tab", { name: "全部", exact: true })
      .locator("svg.record-kind-icon"),
  ).toHaveCount(0);
}

async function observeIconTerrain(page) {
  const source = await (
    await page.request.get("/src/components/TerrainView.vue")
  ).text();
  const path = source.match(
    /import\(["']([^"']*maplibre-gl\.js[^"']*)["']\)/,
  )[1];
  await page.evaluate(async (path) => {
    const library = await import(path),
      add = library.Map.prototype.addControl;
    library.Map.prototype.addControl = function (...args) {
      window.iconTerrain = this;
      return add.apply(this, args);
    };
  }, path);
}

async function enterTerrain(page) {
  await page.getByRole("button", { name: "地圖底圖", exact: true }).click();
  await page.getByRole("radio", { name: "3D地形", exact: true }).click();
  await waitForTerrain(page);
  await waitForTerrainIdle(page, "iconTerrain");
}

test("four real record kinds expose their canonical icon and label in the category tabs without a separate legend", async ({
  page,
}) => {
  await app(page);
  await icons(page);
  await expect(page.locator(".map-record-legend")).toHaveCount(0);
  for (const kind of Object.keys(RECORD_KINDS)) {
    await selectRecordKind(page, RECORD_KINDS[kind]);
    await expect(page.locator("#map .event-pin")).toHaveCount(1);
    await expect(
      page.locator(`#map .event-pin[data-record-kind="${kind}"]`),
    ).toHaveAttribute("data-shape", recordVisual({ record_kind: kind }).shape);
  }
});

test("desktop category icons and all four filters control the real 3D record layer", async ({
  page,
}) => {
  await app(page);
  await observeIconTerrain(page);
  await page.getByRole("tab", { name: "全部", exact: true }).click();
  await expect(page.locator("#map .event-pin")).toHaveCount(4);
  await enterTerrain(page);
  await icons(page);
  for (const kind of Object.keys(RECORD_KINDS)) {
    await selectRecordKind(page, RECORD_KINDS[kind]);
    await expect
      .poll(() =>
        page.evaluate(() =>
          window.iconTerrain
            .getSource("records")
            .serialize()
            .data.features.map((feature) => feature.properties.kind),
        ),
      )
      .toEqual([kind]);
  }
});

test("mobile dark investigation Reader keeps its scoped category icons and exit reachable", async ({
  page,
}, testInfo) => {
  // Initial 3D paint, then Reader camera/resize paint, plus mobile assertions.
  test.setTimeout(60000);
  await page.setViewportSize({ width: 390, height: 844 });
  await app(page);
  await observeIconTerrain(page);
  await enterTerrain(page);
  for (const kind of Object.keys(RECORD_KINDS)) {
    await tab(page, kind).scrollIntoViewIfNeeded();
    await expect.poll(() => hittable(tab(page, kind))).toBe(true);
  }
  await page.getByLabel("外觀", { exact: true }).selectOption("dark");
  await icons(page);
  await readRecord(page, records[1].title);
  await waitForTerrain(page);
  await waitForTerrainIdle(page, "iconTerrain");
  await icons(page, ["survey", "simulation", "research"]);
  await expect(
    page
      .getByRole("tablist", { name: "資料分類", exact: true })
      .getByRole("tab"),
  ).toHaveCount(3);
  await expect(tab(page, "event")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "返回導覽", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await expect(page.locator(".map-record-legend")).toHaveCount(0);
  await page.screenshot({
    path: testInfo.outputPath("tabs-icons-mobile-3d-dark.png"),
  });
});

test("mobile event Reader keeps north, zoom, drawing and its scoped category icon usable without a legend footer", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await app(page);
  await observeIconTerrain(page);
  await icons(page);
  await readRecord(page, records[0].title);
  await expect
    .poll(() => hittable(page.getByLabel("指北針", { exact: true })))
    .toBe(true);
  await expect
    .poll(() =>
      hittable(page.getByRole("button", { name: "Zoom in", exact: true })),
    )
    .toBe(true);
  await expect(page.locator(".map-record-legend")).toHaveCount(0);
  await enterTerrain(page);
  await icons(page, ["event"]);
  await expect(
    page
      .getByRole("tablist", { name: "資料分類", exact: true })
      .getByRole("tab"),
  ).toHaveCount(1);
  await expect(
    page.getByRole("button", { name: "返回導覽", exact: true }),
  ).toBeVisible();
  for (const name of ["3D 指北針：回正北方（保持傾角）", "放大地形"])
    await expect
      .poll(() => hittable(page.getByRole("button", { name, exact: true })))
      .toBe(true);
  const reader = await page
    .getByRole("dialog", { name: "事件網頁閱讀區", exact: true })
    .boundingBox();
  expect(reader.height).toBeGreaterThanOrEqual(280);
  expect(reader.y + reader.height).toBeLessThanOrEqual(845);
  await page.screenshot({
    path: testInfo.outputPath("tabs-icons-reader-mobile.png"),
  });
  await expect(
    page.getByRole("button", { name: "建立標註", exact: true }),
  ).toHaveCount(0);
  await enterEditMode(page);
  await expect(
    page.getByRole("dialog", { name: "事件網頁閱讀區", exact: true }),
  ).toHaveCount(0);
  await expect
    .poll(() =>
      hittable(page.getByRole("button", { name: "建立標註", exact: true })),
    )
    .toBe(true);
  await page.getByRole("button", { name: "建立標註", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "標點", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".maplibregl-canvas")).toHaveCount(0);
});

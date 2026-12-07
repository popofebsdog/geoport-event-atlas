import { test, expect } from "@playwright/test";
import {
  observeTerrain,
  waitForTerrain,
  finishTerrainObservation,
} from "./support/terrain.js";
import { readFile } from "node:fs/promises";

test.beforeEach(({ page }) => observeTerrain(page));
test.afterEach(({ page }, testInfo) => finishTerrainObservation(page, testInfo));

const fixture = await readFile(
  new URL("../fixtures/terrain-dem-fixture.png", import.meta.url),
);
async function openTerrain(page) {
  await page.route("**/terrain-harness.html", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><html lang="zh-TW"><head><meta charset="utf-8"></head><body><script type="module" src="/tests/browser/support/terrain-harness.js"></script></body></html>',
    }),
  );
  await page.goto("/terrain-harness.html");
}
async function fixtureImagery(page) {
  await page.route("**/services.arcgisonline.com/**", (route) =>
    route.fulfill({ contentType: "image/png", body: fixture }),
  );
  await page.route("**/tile.openstreetmap.org/**", (route) =>
    route.fulfill({ contentType: "image/png", body: fixture }),
  );
}

test("unsupported WebGL provides a clear return to the existing 2D map", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.startsWith("webgl")
        ? null
        : original.call(this, type, ...args);
    };
  });
  await openTerrain(page);
  await expect(
    page.getByText("此裝置不支援 3D 地形所需的 WebGL", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "返回 2D 地圖", exact: true }).click();
  await expect(page.locator("#returned-2d")).toBeVisible();
});

test("a six-second worker startup within the source budget still renders real terrain", async ({
  page,
}) => {
  let workerRequested = false;
  await page.route(/maplibre-gl-worker.*[?&]worker_file(?:&|$)/, async (route) => {
    workerRequested = true;
    await new Promise((resolve) => setTimeout(resolve, 6000));
    await route.continue().catch(() => {});
  });
  await fixtureImagery(page);
  await page.route("**/elevation-tiles-prod/**", (route) =>
    route.fulfill({ contentType: "image/png", body: fixture }),
  );
  await openTerrain(page);
  await waitForTerrain(page);
  expect(workerRequested).toBe(true);
  expect(
    await page.evaluate(() =>
      window.terrainInstance.queryTerrainElevation([121.4, 24.67]),
    ),
  ).toBeGreaterThan(0);
});

test("a failed DEM never reports ready and offers a working 2D fallback", async ({
  page,
}) => {
  await fixtureImagery(page);
  await page.route("**/elevation-tiles-prod/**", (route) => route.abort());
  await openTerrain(page);
  await waitForTerrain(page, "error");
  await expect(
    page.getByText("地形或影像來源無法載入，請返回 2D 地圖", { exact: true }),
  ).toBeVisible();
  await expect(page.locator('[data-terrain-state="ready"]')).toHaveCount(0);
  await page.getByRole("button", { name: "返回 2D 地圖", exact: true }).click();
  await expect(page.locator("#returned-2d")).toBeVisible();
});

test("stalled terrain has a bounded loading state and releases its map before returning to 2D", async ({
  page,
}) => {
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await page.clock.install();
  await fixtureImagery(page);
  await page.route("**/elevation-tiles-prod/**", async (route) => {
    await gate;
    await route.abort().catch(() => {});
  });
  const requested = page.waitForRequest("**/elevation-tiles-prod/**");
  try {
    await openTerrain(page);
    await requested;
    await page.clock.fastForward(16000);
    await expect(
      page.getByText("地形載入逾時，請返回 2D 地圖", { exact: true }),
    ).toBeVisible();
    await expect(page.locator(".maplibregl-canvas")).toHaveCount(0);
    await page
      .getByRole("button", { name: "返回 2D 地圖", exact: true })
      .click();
    await expect(page.locator("#returned-2d")).toBeVisible();
  } finally {
    release();
  }
});

test("real WebGL terrain uses DEM, keeps styled holes, selects records, synchronizes views and disposes", async ({
  page,
}) => {
  // This scenario covers multiple source loads, camera moves and cleanup.
  // Each source/interaction assertion retains its own bounded deadline.
  test.setTimeout(90000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await fixtureImagery(page);
  await page.route("**/elevation-tiles-prod/**", (route) =>
    route.fulfill({ contentType: "image/png", body: fixture }),
  );
  await openTerrain(page);
  await waitForTerrain(page);
  const detail = await page.evaluate(() => {
    const map = window.terrainInstance;
    return {
      terrain: map.getTerrain(),
      height: map.queryTerrainElevation([121.4, 24.67]),
      source: map.getStyle().sources["terrain-dem"],
      rings: map.getSource("annotations").serialize().data.features[0].geometry
        .coordinates.length,
    };
  });
  expect(detail.terrain).toEqual({ source: "terrain-dem", exaggeration: 1 });
  expect(detail.height).toBeGreaterThan(0);
  expect(detail.source.type).toBe("raster-dem");
  expect(detail.rings).toBe(2);
  await expect(page.locator(".maplibregl-popup")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "選取3D紀錄：現調測點", exact: true })).toHaveCount(1);
  await page
    .getByRole("button", { name: "選取3D紀錄：模擬結果", exact: true })
    .press("Enter");
  await expect
    .poll(() => page.evaluate(() => window.selectedRecord))
    .toBe("simulation");
  await page.evaluate(() => {
    const fixture = window.terrainFixture;
    fixture.events.value = fixture.events.value.map((row) => ({
      ...row,
      lat: 24.67,
      lng: 121.4,
    }));
    fixture.selected.value = "";
  });
  await expect
    .poll(() =>
      page.evaluate(
        () => {
          const map = window.terrainInstance,
            point = map.project([121.4, 24.67]);
          return [
            ...new Set(
              map
                .queryRenderedFeatures(point, { layers: ["records"] })
                .map((feature) => feature.properties.id),
            ),
          ].sort();
        },
      ),
    )
    .toEqual(["simulation", "survey"]);
  const sharedPoint = await page.evaluate(() => {
    const point = window.terrainInstance.project([121.4, 24.67]);
    return { x: point.x, y: point.y };
  });
  await page.locator(".maplibregl-canvas").click({ position: sharedPoint });
  await expect.poll(() => page.evaluate(() => window.selectedRecord)).toBe("survey");
  await expect(page.locator(".maplibregl-popup")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "選取3D紀錄：現調測點", exact: true })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "選取3D紀錄：模擬結果", exact: true })).toHaveCount(1);
  await page.getByRole("button", { name: "選取3D紀錄：模擬結果", exact: true }).press("Enter");
  await expect.poll(() => page.evaluate(() => window.selectedRecord)).toBe("simulation");
  // Clear only the observation: the real focused prop remains simulation.
  await page.evaluate(() => { window.selectedRecord = ""; });
  await page.locator(".maplibregl-canvas").click({ position: sharedPoint });
  await expect.poll(() => page.evaluate(() => window.selectedRecord)).toBe("simulation");
  await expect(page.locator(".maplibregl-popup")).toHaveCount(0);
  await page.evaluate(() => {
    window.terrainFixture.features.value = [];
    window.terrainFixture.baseMap.value = "basic";
  });
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.terrainInstance.getSource("annotations").serialize().data
            .features.length,
      ),
    )
    .toBe(0);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.terrainInstance.getStyle().sources[
            window.terrainInstance.getLayer("imagery").source
          ].attribution,
      ),
    )
    .toContain("OpenStreetMap");
  await page.evaluate(() =>
    window.terrainFixture.map.setView([24.68, 121.41], 13.5, {
      animate: false,
    }),
  );
  await expect
    .poll(() =>
      page.evaluate(
        () => Math.round(window.terrainInstance.getZoom() * 10) / 10,
      ),
    )
    .toBe(12.5);
  await page.evaluate(() =>
    window.terrainInstance.jumpTo({ center: [121.42, 24.69], zoom: 12.25 }),
  );
  await expect
    .poll(() => page.evaluate(() => window.terrainFixture.map.getZoom()))
    .toBe(13.25);
  await page.setViewportSize({ width: 720, height: 600 });
  await expect
    .poll(() =>
      page.evaluate(() => window.terrainInstance.getCanvas().clientWidth),
    )
    .toBe(720);
  await page.evaluate(() => window.terrainFixture.unmount());
  await expect
    .poll(() => page.evaluate(() => window.terrainRemoved))
    .toBe(true);
  await page.evaluate(() =>
    window.terrainFixture.map.setView([24.7, 121.4], 12),
  );
  expect(errors).toEqual([]);
});

test("a stalled DEM after moving an already loaded terrain also times out", async ({
  page,
}) => {
  let stalled = false,
    release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await page.clock.install();
  await fixtureImagery(page);
  await page.route("**/elevation-tiles-prod/**", async (route) => {
    if (stalled) {
      await gate;
      await route.abort().catch(() => {});
    } else await route.fulfill({ contentType: "image/png", body: fixture });
  });
  try {
    await openTerrain(page);
    await waitForTerrain(page);
    stalled = true;
    const requested = page.waitForRequest("**/elevation-tiles-prod/**");
    await page.evaluate(() =>
      window.terrainInstance.jumpTo({ center: [121.9, 24.9], zoom: 13 }),
    );
    await requested;
    await page.clock.fastForward(16000);
    await expect(
      page.getByText("地形載入逾時，請返回 2D 地圖", { exact: true }),
    ).toBeVisible();
  } finally {
    release();
  }
});

test("live public Taiwan terrain decodes actual elevation and satellite imagery without fixtures", async ({
  page,
}) => {
  test.skip(
    process.env.ATLAS_LIVE_TERRAIN !== "1",
    "Explicit live-service verification; deterministic cases run separately",
  );
  test.setTimeout(60000);
  await openTerrain(page);
  await waitForTerrain(page, "ready", {
    timeout: 45000,
  });
  const evidence = await page.evaluate(() => ({
    terrain: window.terrainInstance.getTerrain(),
    height: window.terrainInstance.queryTerrainElevation([121.4, 24.67]),
    imagery: window.terrainInstance.isSourceLoaded("imagery"),
    dem: window.terrainInstance.isSourceLoaded("terrain-dem"),
    pitch: window.terrainInstance.getPitch(),
  }));
  expect(evidence.height).toBeGreaterThan(100);
  expect(evidence.height).toBeLessThan(3500);
  expect(evidence.imagery).toBe(true);
  expect(evidence.dem).toBe(true);
  expect(evidence.pitch).toBeGreaterThan(40);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.terrainInstance.queryRenderedFeatures({ layers: ["records"] })
            .length,
      ),
    )
    .toBeGreaterThan(0);
  await page.screenshot({ path: ".local/terrain-live.png" });
  console.log("LIVE TERRAIN", JSON.stringify(evidence));
});

import { test, expect } from "@playwright/test";
import {
  observeTerrain,
  observeTerrainCompass,
  TERRAIN_STATE_TIMEOUT,
  waitForTerrain,
  waitForTerrainIdle,
  finishTerrainObservation,
} from "./support/terrain.js";
import { API_BASE, UI_ORIGIN } from "./support/api";
import { readRecord, selectRecordKind, enterEditMode } from "./support/records.js";
test.beforeEach(({ page }) => observeTerrain(page));
test.afterEach(({ page }, testInfo) => finishTerrainObservation(page, testInfo));

const headers = {
  Origin: UI_ORIGIN,
  Authorization: "Bearer local-development-only-not-for-production",
};
test("the real application enters the 3D view and can recover to 2D when WebGL is unavailable", async ({
  page,
  request,
}) => {
  const response = await request.post(API_BASE + "/api/projects", {
    headers,
    data: { name: "1203 3D入口", lat: 24.67, lng: 121.4 },
  });
  expect(response.status()).toBe(201);
  const project = await response.json();
  try {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type === "webgl" || type === "webgl2"
          ? null
          : original.call(this, type, ...args);
      };
    });
    await page.route("**/tile.openstreetmap.org/**", (r) => r.abort());
    await page.route("**/services.arcgisonline.com/**", (r) => r.abort());
    await page.goto(`/#/projects/${project.id}`);
    await page.getByRole("button", { name: "地圖底圖", exact: true }).click();
    await page.getByRole("radio", { name: "3D地形", exact: true }).click();
    await expect(
      page.getByRole("region", { name: "3D 地形", exact: true }),
    ).toBeVisible();
    await expect(page.getByText(/不支援 3D 地形所需的 WebGL/)).toBeVisible();
    await page
      .getByRole("button", { name: "返回 2D 地圖", exact: true })
      .click();
    await expect(
      page.getByRole("region", { name: "3D 地形", exact: true }),
    ).toHaveCount(0);
    await expect(page.locator("#map")).toBeVisible();
    await enterEditMode(page);
  await page.getByRole("button", { name: "建立標註", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "標點", exact: true }),
    ).toBeVisible();
  } finally {
    await fetch(`${API_BASE}/api/projects/${project.id}`, {
      method: "DELETE",
      headers,
    });
  }
});

async function populatedProject(request) {
  const created = await request.post(API_BASE + "/api/projects", {
    headers,
    data: { name: "3D主畫面資料驗收", lat: 24.67, lng: 121.4 },
  });
  expect(created.status()).toBe(201);
  const project = await created.json();
  const events = [];
  for (const [title, record_kind, occurred_at, lat, lng] of [
    ["地形事件甲", "event", "2026-12-01T01:00:00Z", 24.67, 121.4],
    ["地形事件乙", "event", "2026-12-03T01:00:00Z", 24.675, 121.405],
    ["地形模擬", "simulation", "2026-12-03T02:00:00Z", 24.672, 121.402],
  ]) {
    const response = await request.post(
      `${API_BASE}/api/projects/${project.id}/events`,
      {
        headers,
        data: { title, description: "", record_kind, occurred_at, lat, lng },
      },
    );
    expect(response.status()).toBe(201);
    events.push(await response.json());
  }
  const response = await request.post(
    `${API_BASE}/api/projects/${project.id}/features`,
    {
      headers,
      data: {
        geojson: {
          type: "FeatureCollection",
          features: [null, events[0].id, events[1].id].map(
            (event_id, index) => ({
              type: "Feature",
              properties: {
                name: ["共同地形點", "事件甲範圍", "事件乙路線"][index],
                event_id,
                style: { color: "#b42318" },
              },
              geometry: {
                type: "Point",
                coordinates: [121.4 + index * 0.001, 24.67 + index * 0.001],
              },
            }),
          ),
        },
      },
    },
  );
  expect(response.status()).toBe(201);
  return { project, events, features: (await response.json()).items };
}
async function terrainSources(page, { fail = false } = {}) {
  const { readFile } = await import("node:fs/promises");
  const image = await readFile(
    new URL("../fixtures/terrain-dem-fixture.png", import.meta.url),
  );
  for (const pattern of [
    "**/services.arcgisonline.com/**",
    "**/tile.openstreetmap.org/**",
  ])
    await page.route(pattern, (route) =>
      route.fulfill({
        contentType: "image/png",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: image,
      }),
    );
  await page.route("**/elevation-tiles-prod/**", (route) =>
    fail
      ? route.abort()
      : route.fulfill({
          contentType: "image/png",
          headers: { "Access-Control-Allow-Origin": "*" },
          body: image,
        }),
  );
  await page.route("**/mapagent.fcgi?*", (route) =>
    route.fulfill({ contentType: "image/png", body: image }),
  );
  await page.route("**/api/geology/legend?*", (route) =>
    route.fulfill({
      json: {
        items: [],
        sourceUrl: "https://geomap.gsmma.gov.tw/gsb108-1/list_service.cfm",
        scale: "1:50,000",
      },
    }),
  );
}
async function observeRealTerrain(page) {
  // Observe the actual MapLibre instance through its public API, without adding
  // test/debug state to the production component.
  const source = await (
    await page.request.get("/src/components/TerrainView.vue")
  ).text();
  const path = source.match(
    /import\(["']([^"']*maplibre-gl\.js[^"']*)["']\)/,
  )?.[1];
  expect(path).toBeTruthy();
  await page.evaluate(async (path) => {
    const library = await import(path),
      original = library.Map.prototype.addControl;
    window.appTerrainMaps = [];
    window.appTerrainRemovals = 0;
    window.appTerrainErrors = [];
    library.Map.prototype.addControl = function (...args) {
      if (!window.appTerrainMaps.includes(this)) {
        window.appTerrainMaps.push(this);
        window.appTerrain = this;
        this.on("remove", () => window.appTerrainRemovals++);
        this.on("error", (event) =>
          window.appTerrainErrors.push(event.error?.message),
        );
      }
      return original.apply(this, args);
    };
  }, path);
}
async function open3d(page) {
  await page.getByRole("button", { name: "地圖底圖", exact: true }).click();
  await page.getByRole("radio", { name: "3D地形", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "關閉底圖選單", exact: true }),
  ).toHaveCount(0);
}

test("overview 3D mounts a real terrain scene with no projects and returns to painted 2D", async ({ page }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await terrainSources(page);
  await page.goto("/#/");
  await observeRealTerrain(page);
  await open3d(page);
  await waitForTerrain(page);
  await expect(page.locator("#overview-map")).toHaveCSS("visibility", "hidden");
  await expect(page.locator(".maplibregl-canvas")).toBeVisible();
  expect(await page.evaluate(() => window.appTerrain.queryTerrainElevation(window.appTerrain.getCenter()))).toBeGreaterThan(0);
  await page.getByRole("button", { name: "地圖圖層", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "顯示地質圖圖層", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "關閉圖層選單", exact: true }).click();
  await page.getByRole("button", { name: "返回 2D 地圖", exact: true }).click();
  await expect(page.locator(".terrain-view")).toHaveCount(0);
  await expect(page.locator("#overview-map")).toHaveCSS("visibility", "visible");
  await expect(page.locator("#overview-map img.leaflet-tile-loaded").first()).toBeVisible();
  expect(await page.locator("#overview-map img.leaflet-tile-loaded").first().evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  await expect.poll(() => page.evaluate(() => window.appTerrainRemovals)).toBe(1);
  expect(errors).toEqual([]);
});

test("overview 3D project selection opens the project and releases the overview scene", async ({ page, request }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const response = await request.post(API_BASE + "/api/projects", {
    headers, data: { name: "首頁3D專案點", lat: 24.67, lng: 121.4 },
  });
  expect(response.status()).toBe(201);
  const project = await response.json();
  try {
    await terrainSources(page);
    await page.goto("/#/");
    await observeRealTerrain(page);
    await open3d(page);
    await waitForTerrain(page);
    await page.getByRole("button", { name: "開啟3D專案：首頁3D專案點", exact: true }).press("Enter");
    await expect(page.getByRole("heading", { name: "首頁3D專案點", exact: true })).toBeVisible();
    await expect(page.locator("#map")).toBeVisible();
    await expect(page.locator(".terrain-view")).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.appTerrainRemovals)).toBe(1);
    await page.getByRole("button", { name: "所有地區專案", exact: true }).click();
    await open3d(page);
    await waitForTerrain(page);
    await page.evaluate(() => window.appTerrain.jumpTo({ center: [121.4, 24.67], zoom: 12 }));
    await waitForTerrainIdle(page);
    await expect.poll(() => page.evaluate(id => window.appTerrain.queryRenderedFeatures({ layers: ["records"] }).some(feature =>
      feature.properties.id === id && feature.properties.color === "#1967d2" && feature.properties.icon === "project"), project.id)).toBe(true);
    const point = await page.evaluate(() => {
      const point = window.appTerrain.project([121.4, 24.67]);
      return { x: point.x, y: point.y };
    });
    await page.locator(".maplibregl-canvas").click({ position: point });
    await expect(page.getByRole("heading", { name: "首頁3D專案點", exact: true })).toBeVisible();
    await expect(page.locator(".terrain-view")).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.appTerrainRemovals)).toBe(2);
    expect(errors).toEqual([]);
  } finally {
    await request.delete(`${API_BASE}/api/projects/${project.id}`, { headers });
  }
});

test("overview 3D unsupported devices can return to 2D and start picking a project", async ({ page }) => {
  await terrainSources(page);
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      return type.startsWith("webgl") ? null : original.call(this, type, ...args);
    };
  });
  await page.goto("/#/");
  await open3d(page);
  await expect(page.getByText("此裝置不支援 3D 地形所需的 WebGL", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "點擊地圖建立專案", exact: true }).click();
  await expect(page.locator(".terrain-view")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "取消選點", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "取消選點", exact: true }).click();
});

test("overview 3D mobile basemaps and repeated returns preserve the actual camera and painted tiles", async ({ page }) => {
  test.setTimeout(60000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await terrainSources(page);
  await page.goto("/#/");
  await observeRealTerrain(page);
  await page.getByRole("button", { name: "點擊地圖建立專案", exact: true }).click();
  await open3d(page);
  await waitForTerrain(page);
  await expect(page.getByRole("button", { name: "點擊地圖建立專案", exact: true })).toHaveAttribute("aria-pressed", "false");
  await page.evaluate(() => window.appTerrain.jumpTo({ center: [121.4, 24.67], zoom: 12.25 }));
  await waitForTerrain(page);
  await waitForTerrainIdle(page);
  await page.getByRole("button", { name: "地圖底圖", exact: true }).click();
  await page.getByRole("radio", { name: "基本地圖", exact: true }).check();
  await waitForTerrain(page);
  expect(await page.evaluate(() => window.appTerrain.getStyle().sources[window.appTerrain.getLayer("imagery").source].attribution)).toContain("OpenStreetMap");
  await page.getByRole("radio", { name: "衛星影像", exact: true }).check();
  await waitForTerrain(page);
  await page.getByRole("button", { name: "關閉底圖選單", exact: true }).click();
  const beforeCollapse = await page.evaluate(() => window.appTerrain.getCenter().toArray());
  await page.getByRole("button", { name: "收合專案清單", exact: true }).click();
  await waitForTerrainIdle(page);
  const collapseDrift = await page.evaluate(previous => {
    const map = window.appTerrain, before = map.project(previous), after = map.project(map.getCenter());
    return Math.hypot(before.x - after.x, before.y - after.y);
  }, beforeCollapse);
  expect(collapseDrift).toBeLessThanOrEqual(1);
  await page.getByRole("button", { name: /顯示 \d+ 個專案/ }).click();
  await waitForTerrainIdle(page);
  for (let round = 0; round < 2; round++) {
    const camera = await page.evaluate(() => ({ center: window.appTerrain.getCenter().toArray(), zoom: window.appTerrain.getZoom() }));
    await page.getByRole("button", { name: "返回 2D 地圖", exact: true }).click();
    await expect(page.locator("#overview-map")).toHaveCSS("visibility", "visible");
    await expect(page.locator("#overview-map img.leaflet-tile-loaded").first()).toBeVisible();
    await open3d(page);
    await waitForTerrain(page);
    await waitForTerrainIdle(page);
    // Leaflet remeasures its rounded pixel origin after resize; preserve the
    // painted location within one pixel, rather than a fractional metre.
    const restored = await page.evaluate(previous => {
      const map = window.appTerrain, before = map.project(previous.center), after = map.project(map.getCenter());
      return { pixels: Math.hypot(before.x - after.x, before.y - after.y), zoom: map.getZoom() };
    }, camera);
    expect(restored.pixels).toBeLessThanOrEqual(1);
    expect(restored.zoom).toBeCloseTo(camera.zoom, 5);
  }
  await page.getByRole("button", { name: "返回 2D 地圖", exact: true }).click();
  await expect(page.locator(".terrain-view")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.appTerrainRemovals)).toBe(3);
  expect(errors).toEqual([]);
});

async function expectPainted2d(page) {
  await expect(page.locator("#map")).toHaveClass(/leaflet-container/);
  await expect
    .poll(
      () =>
        page.locator("#map .leaflet-tile-loaded").evaluateAll((tiles) => {
          const container = document
            .querySelector("#map")
            .getBoundingClientRect();
          return tiles.filter((tile) => {
            const bounds = tile.getBoundingClientRect(),
              style = getComputedStyle(tile);
            return (
              tile.complete &&
              tile.naturalWidth > 0 &&
              bounds.width > 100 &&
              bounds.height > 100 &&
              style.visibility === "visible" &&
              bounds.right > container.left &&
              bounds.left < container.right &&
              bounds.bottom > container.top &&
              bounds.top < container.bottom
            );
          }).length;
        }),
      { timeout: 20000 },
    )
    .toBeGreaterThan(0);
  await expect(page.locator(".maplibregl-canvas")).toHaveCount(0);
}

test("live basemap stays painted after dark Reader and repeated desktop/mobile 3D returns", async ({
  page,
  request,
}, testInfo) => {
  test.skip(
    process.env.ATLAS_LIVE_TERRAIN_RETURN !== "1",
    "Explicit real external imagery/DEM verification; no tile routes or fixtures",
  );
  test.setTimeout(120000);
  const data = await populatedProject(request),
    errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto(`/#/projects/${data.project.id}`);
    await observeRealTerrain(page);
    await page.getByLabel("外觀", { exact: true }).selectOption("dark");
    await expectPainted2d(page);
    const initialClasses = await page.locator("#map").getAttribute("class");
    await readRecord(page, "地形事件甲");
    await expect(
      page.getByRole("dialog", { name: "事件網頁閱讀區", exact: true }),
    ).toBeVisible();
    await open3d(page);
    await waitForTerrain(page, "ready", {
      timeout: 45000,
    });
    await page.getByRole("button", { name: "展開閱讀區", exact: true }).click();
    await expect(page.locator(".project-map-panel")).toBeHidden();
    await page.getByRole("button", { name: "縮回閱讀區", exact: true }).click();
    await waitForTerrain(page, "ready", {
      timeout: 45000,
    });
    await page
      .getByRole("button", { name: "返回 2D 地圖", exact: true })
      .click();
    await page.screenshot({
      path: testInfo.outputPath("live-return-before-assert.png"),
    });
    await expectPainted2d(page);
    for (const name of initialClasses
      .split(/\s+/)
      .filter((name) => name.startsWith("leaflet-")))
      await expect(page.locator("#map")).toHaveClass(
        new RegExp(`\\b${name}\\b`),
      );
    await page
      .getByRole("button", { name: "返回導覽", exact: true })
      .click();
    await page.setViewportSize({ width: 390, height: 844 });
    for (let cycle = 0; cycle < 2; cycle++) {
      await open3d(page);
      await waitForTerrain(page, "ready", {
        timeout: 45000,
      });
      await page.getByRole("button", { name: "時間軸", exact: true }).click();
      await expect(page.locator(".project-map-panel")).toBeHidden();
      await page.getByRole("button", { name: "地圖", exact: true }).click();
      await waitForTerrain(page, "ready", {
        timeout: 45000,
      });
      await page
        .getByRole("button", { name: "返回 2D 地圖", exact: true })
        .click();
      await expectPainted2d(page);
    }
    // Exit while the asynchronous terrain module is mounting, then re-enter.
    await open3d(page);
    await page
      .getByRole("button", { name: "返回 2D 地圖", exact: true })
      .click();
    await expectPainted2d(page);
    await page.screenshot({
      path: testInfo.outputPath("live-return-mobile-painted.png"),
    });
    await expect
      .poll(() =>
        page.evaluate(
          () => window.appTerrainRemovals === window.appTerrainMaps.length,
        ),
      )
      .toBe(true);
    expect(errors).toEqual([]);
  } finally {
    await request.delete(`${API_BASE}/api/projects/${data.project.id}`, {
      headers,
    });
  }
});

async function prepareCompassCamera(page, camera) {
  // jumpTo changes the public camera immediately, but the software renderer may
  // still be preparing terrain/tiles for that angle. Test the next interaction
  // after that setup has painted, rather than charging it to the click budget.
  const painted = await page.evaluate(
    ({ camera, timeout }) => new Promise((resolve) => {
      const map = window.appTerrain;
      const finish = (ready) => {
        clearTimeout(timer);
        map.off("idle", onIdle);
        resolve(ready);
      };
      const onIdle = () => finish(map.areTilesLoaded() && !map.isMoving());
      const timer = setTimeout(() => finish(false), timeout);
      map.once("idle", onIdle);
      map.jumpTo(camera);
    }),
    { camera, timeout: TERRAIN_STATE_TIMEOUT },
  );
  expect(painted, "the setup camera must finish rendering within its bounded budget")
    .toBe(true);
}

test("3D compass visibly labels north, follows bearing, resets north with keyboard and preserves pitch", async ({
  page,
  request,
}) => {
  // Initial loading, two painted camera setups and two independent inputs.
  // The reset assertions below retain their original five-second deadline.
  test.setTimeout(60000);
  const data = await populatedProject(request);
  try {
    await terrainSources(page);
    await page.goto(`/#/projects/${data.project.id}`);
    await observeRealTerrain(page);
    await selectRecordKind(page, "事件時間軸");
    await open3d(page);
    await waitForTerrain(page);
    await observeTerrainCompass(page);
    const compass = page.getByRole("button", {
      name: "3D 指北針：回正北方（保持傾角）",
      exact: true,
    });
    await expect(compass).toBeVisible();
    await expect(compass.getByText("N", { exact: true })).toBeVisible();
    await prepareCompassCamera(page, { bearing: 73, pitch: 62 });
    await expect
      .poll(() =>
        compass.locator(".maplibregl-ctrl-icon").evaluate((node) => {
          const m = new DOMMatrix(getComputedStyle(node).transform);
          return (Math.atan2(m.b, m.a) * 180) / Math.PI;
        }),
      )
      .toBeCloseTo(-73);
    await expect(
      page.locator(".terrain-view .maplibregl-ctrl-compass"),
    ).toHaveCount(1);
    await expect(
      page.locator(".terrain-view .maplibregl-ctrl-zoom-in"),
    ).toHaveCount(1);
    await compass.press("Enter");
    await expect
      .poll(() => page.evaluate(() => Math.abs(window.appTerrain.getBearing())))
      .toBeLessThan(0.01);
    expect(await page.evaluate(() => window.appTerrain.getPitch())).toBeCloseTo(
      62,
    );
    await page.setViewportSize({ width: 390, height: 844 });
    // Let browser layout/ResizeObserver delivery and the real renderer settle
    // before testing the next input, rather than sampling the old canvas size.
    await page.evaluate(() => new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    ));
    await waitForTerrain(page);
    await waitForTerrainIdle(page);
    await expect.poll(() => page.evaluate(() => {
      const map = window.appTerrain, canvas = map.getCanvas(), container = map.getContainer();
      return canvas.clientWidth === container.clientWidth &&
        canvas.clientHeight === container.clientHeight && !map.isMoving();
    })).toBe(true);
    await expect
      .poll(() =>
        compass.evaluate((node) => {
          const b = node.getBoundingClientRect();
          const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
          window.terrainCompassHit = {
            bounds: { x: b.x, y: b.y, width: b.width, height: b.height },
            hit: hit ? { tag: hit.tagName, className: hit.className, text: hit.textContent?.slice(0, 120) } : null,
            viewport: { width: innerWidth, height: innerHeight, scrollX, scrollY },
          };
          return node.contains(hit);
        }),
      )
      .toBe(true);
    await prepareCompassCamera(page, { bearing: -48, pitch: 45 });
    await compass.click();
    await expect
      .poll(() => page.evaluate(() => Math.abs(window.appTerrain.getBearing())))
      .toBeLessThan(0.01);
    expect(await page.evaluate(() => window.appTerrain.getPitch())).toBeCloseTo(
      45,
    );
  } finally {
    await request.delete(`${API_BASE}/api/projects/${data.project.id}`, {
      headers,
    });
  }
});

const recordIds = (page) =>
  page.evaluate(() =>
    window.appTerrain
      .getSource("records")
      .serialize()
      .data.features.map((feature) => feature.properties.id)
      .sort(),
  );
const annotationIds = (page) =>
  page.evaluate(() =>
    window.appTerrain
      .getSource("annotations")
      .serialize()
      .data.features.map((feature) => feature.properties.id)
      .sort(),
  );

const terrainTest = test.extend({
  terrainData: async ({ request }, use) => {
    const data = await populatedProject(request);
    try {
      await use(data);
    } finally {
      // Fixture teardown runs before its request dependency is disposed, even
      // when the test times out, so cleanup cannot hide the failing UI step.
      await request.delete(`${API_BASE}/api/projects/${data.project.id}`, { headers });
    }
  },
  otherProject: async ({ request }, use) => {
    const response = await request.post(API_BASE + "/api/projects", {
      headers,
      data: { name: "切換後的3D專案", lat: 24.68, lng: 121.41 },
    });
    expect(response.status()).toBe(201);
    const other = await response.json();
    try {
      await use(other);
    } finally {
      await request.delete(`${API_BASE}/api/projects/${other.id}`, { headers });
    }
  },
});

async function enterPopulatedTerrain(page, data) {
  await terrainSources(page);
  await page.goto(`/#/projects/${data.project.id}`);
  await observeRealTerrain(page);
  await expect(page.locator(".terrain-view")).toHaveCount(0);
  await selectRecordKind(page, "事件時間軸");
  await expectPainted2d(page);
  await page.getByRole("button", { name: "地圖圖層", exact: true }).click();
  await page.getByRole("tab", { name: "標註", exact: true }).click();
  await page
    .getByRole("checkbox", { name: "顯示標註圖層", exact: true })
    .check();
  await page.getByRole("tab", { name: "地質資料", exact: true }).click();
  await page
    .getByRole("checkbox", { name: "顯示地質圖圖層", exact: true })
    .check();
  await open3d(page);
  await waitForTerrain(page);
  await expect
    .poll(() => recordIds(page))
    .toEqual(
      data.events
        .slice(0, 2)
        .map((row) => row.id)
        .sort(),
    );
  await expect
    .poll(() => annotationIds(page))
    .toEqual(data.features.map((row) => row.id).sort());
  expect(await page.evaluate(() => window.appTerrain.getTerrain())).toEqual({
    source: "terrain-dem",
    exaggeration: 1,
  });
  expect(
    await page.evaluate(() =>
      window.appTerrain.queryTerrainElevation([121.4, 24.67]),
    ),
  ).toBeGreaterThan(0);
  await waitForTerrainIdle(page);
}

terrainTest("real App 3D keeps record and annotation geometry, themes and Reader focus", async ({
  page, terrainData: data,
}, testInfo) => {
  test.setTimeout(60000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await enterPopulatedTerrain(page, data);
  for (const theme of ["light", "dark"]) {
    await page.getByLabel("外觀", { exact: true }).selectOption(theme);
    // Measure the settled theme, not an arbitrary frame of the color transition.
    await page
      .getByRole("button", { name: "選取3D紀錄：地形事件甲", exact: true })
      .evaluate((node) =>
        Promise.all(node.getAnimations().map((animation) => animation.finished)),
      );
    const contrast = await page
      .getByRole("button", { name: "選取3D紀錄：地形事件甲", exact: true })
      .evaluate((node) => {
        const style = getComputedStyle(node);
        const luminance = (value) => {
          const rgb = value
            .match(/\d+(?:\.\d+)?/g)
            .slice(0, 3)
            .map(Number)
            .map((n) => n / 255)
            .map((n) =>
              n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4,
            );
          return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
        };
        const a = luminance(style.color),
          b = luminance(style.backgroundColor);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      });
    expect(contrast, `${theme} terrain keyboard record contrast`)
      .toBeGreaterThanOrEqual(4.5);
  }
  await page
    .getByRole("button", { name: "選取3D紀錄：地形事件甲", exact: true })
    .press("Enter");
  await expect(
    page.getByRole("dialog", { name: "事件網頁閱讀區", exact: true }),
  ).toBeVisible();
  const committedReader = page.getByRole("dialog", { name: "事件網頁閱讀區", exact: true });
  await expect(committedReader.locator("header h2")).toHaveText("地形事件甲");
  await expect(committedReader).toHaveAttribute("aria-busy", "false");
  await expect
    .poll(() => annotationIds(page))
    .toEqual([data.features[0].id, data.features[1].id].sort());
  await expect
    .poll(() =>
      page.evaluate(() =>
        Math.abs(
          window.appTerrain.getCanvas().clientWidth -
            document.querySelector(".project-map-canvas").clientWidth,
        ),
      ),
    )
    .toBeLessThanOrEqual(1);
  await waitForTerrainIdle(page);
  await page.screenshot({
    path: testInfo.outputPath("terrain-main-reader-desktop.png"),
  });
  await page.getByRole("button", { name: "返回導覽", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "事件網頁閱讀區", exact: true })).toHaveCount(0);
  await expect.poll(() => recordIds(page)).toEqual(data.events.slice(0, 2).map((row) => row.id).sort());
  await waitForTerrainIdle(page);
  expect(errors).toEqual([]);
});

terrainTest("real App 3D independently preserves annotation visibility, basemaps and date/kind filters", async ({
  page, terrainData: data,
}) => {
  test.setTimeout(60000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await enterPopulatedTerrain(page, data);
  await page.getByRole("button", { name: "地圖圖層", exact: true }).click();
  await expect(
    page.getByRole("checkbox", { name: "顯示地質圖圖層", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByText("地質與等高線請切回2D檢視", { exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "標註", exact: true }).click();
  await page
    .getByRole("checkbox", { name: "顯示標註：共同地形點", exact: true })
    .uncheck();
  await expect
    .poll(() => annotationIds(page))
    .toEqual([data.features[1].id, data.features[2].id].sort());
  await page.getByRole("button", { name: "地圖底圖", exact: true }).click();
  await page.getByRole("radio", { name: "基本地圖", exact: true }).check();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.appTerrain.getStyle()?.sources[
            window.appTerrain.getLayer("imagery")?.source
          ]?.attribution,
      ),
    )
    .toContain("OpenStreetMap");
  await waitForTerrain(page);
  await waitForTerrainIdle(page);
  await page.getByRole("radio", { name: "衛星影像", exact: true }).check();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.appTerrain.getStyle()?.sources[
            window.appTerrain.getLayer("imagery")?.source
          ]?.attribution,
      ),
    )
    .toContain("Esri");
  await waitForTerrain(page);
  await waitForTerrainIdle(page);
  await page
    .getByRole("button", { name: "關閉底圖選單", exact: true })
    .click();
  await selectRecordKind(page, "事件時間軸");
  await page.locator(".timeline-filters summary").click();
  await page.getByLabel("起日", { exact: true }).fill("2026-12-02");
  await expect.poll(() => recordIds(page)).toEqual([data.events[1].id]);
  await page.getByLabel("起日", { exact: true }).fill("");
  await expect
    .poll(() => recordIds(page))
    .toEqual(
      data.events
        .slice(0, 2)
        .map((row) => row.id)
        .sort(),
    );
  await selectRecordKind(page, "模擬與分析");
  await expect.poll(() => recordIds(page)).toEqual([data.events[2].id]);
  await waitForTerrainIdle(page);
  expect(errors).toEqual([]);
});

terrainTest("mobile real App 3D restores painted 2D, external layers and drawing", async ({
  page, terrainData: data,
}, testInfo) => {
  test.setTimeout(60000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await enterPopulatedTerrain(page, data);
  await page.getByRole("button", { name: "地圖圖層", exact: true }).click();
  await page.getByRole("tab", { name: "標註", exact: true }).click();
  await page.getByRole("checkbox", { name: "顯示標註：共同地形點", exact: true }).uncheck();
  await expect.poll(() => annotationIds(page))
    .toEqual([data.features[1].id, data.features[2].id].sort());
  await page.getByRole("button", { name: "關閉圖層選單", exact: true }).click();
  await selectRecordKind(page, "模擬與分析");
  await expect.poll(() => recordIds(page)).toEqual([data.events[2].id]);
  await waitForTerrainIdle(page);
  await expect(page.locator(".terrain-view")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const compass = page.locator(".terrain-view .maplibregl-ctrl-compass");
  await expect
    .poll(() =>
      compass.evaluate((node) => {
        const bounds = node.getBoundingClientRect();
        return node.contains(
          document.elementFromPoint(
            bounds.x + bounds.width / 2,
            bounds.y + bounds.height / 2,
          ),
        );
      }),
    )
    .toBe(true);
  await compass.click();
  await waitForTerrainIdle(page);
  await page.screenshot({
    path: testInfo.outputPath("terrain-main-mobile.png"),
  });
  await page
    .getByRole("button", { name: "返回 2D 地圖", exact: true })
    .click();
  await expect(page.locator(".terrain-view")).toHaveCount(0);
  await expect(page.locator("#map")).toBeVisible();
  await expectPainted2d(page);
  await expect
    .poll(() => page.evaluate(() => window.appTerrainRemovals))
    .toBe(1);
  await page.getByRole("button", { name: "地圖圖層", exact: true }).click();
  await page.getByRole("tab", { name: "地質資料", exact: true }).click();
  await expect(
    page.getByRole("checkbox", { name: "顯示地質圖圖層", exact: true }),
  ).toBeEnabled();
  await expect(
    page.getByRole("checkbox", { name: "顯示地質圖圖層", exact: true }),
  ).toBeChecked();
  await enterEditMode(page);
  await page.getByRole("button", { name: "建立標註", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "標點", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "標點", exact: true }).click();
  await page.locator("#map").click({ position: { x: 80, y: 160 } });
  await expect(
    page.getByRole("dialog", { name: "儲存地圖標註", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("dialog", { name: "儲存地圖標註", exact: true })
    .getByRole("button", { name: "取消", exact: true })
    .click();
  expect(errors).toEqual([]);
});

terrainTest("real App DEM failure can retry into a real loaded 3D scene", async ({
  page, terrainData: data,
}) => {
  test.setTimeout(60000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await terrainSources(page, { fail: true });
  await page.goto(`/#/projects/${data.project.id}`);
  await observeRealTerrain(page);
  await open3d(page);
  await waitForTerrain(page, "error");
  await expect(
    page.getByText("地形或影像來源無法載入，請返回 2D 地圖", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "返回 2D 地圖", exact: true })
    .click();
  await expect(page.locator("#map")).toBeVisible();
  await expectPainted2d(page);
  await expect.poll(() => page.evaluate(() => window.appTerrainRemovals)).toBe(1);
  await page.unroute("**/elevation-tiles-prod/**");
  const { readFile } = await import("node:fs/promises");
  const image = await readFile(
    new URL("../fixtures/terrain-dem-fixture.png", import.meta.url),
  );
  await page.route("**/elevation-tiles-prod/**", (route) =>
    route.fulfill({ contentType: "image/png", body: image }),
  );
  await open3d(page);
  await waitForTerrain(page);
  await waitForTerrainIdle(page);
  await page.getByRole("button", { name: "返回 2D 地圖", exact: true }).click();
  await expect(page.locator(".terrain-view")).toHaveCount(0);
  await expectPainted2d(page);
  await expect.poll(() => page.evaluate(() => window.appTerrainRemovals)).toBe(2);
  expect(errors).toEqual([]);
});

terrainTest("real App project and overview navigation dispose each real 3D scene without stale callbacks", async ({
  page, terrainData: data, otherProject: other,
}) => {
  test.setTimeout(60000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await terrainSources(page);
  await page.goto(`/#/projects/${data.project.id}`);
  await observeRealTerrain(page);
  await open3d(page);
  await waitForTerrain(page);
  await waitForTerrainIdle(page);
  await page.goto(`/#/projects/${other.id}`);
  await expect(
    page.getByRole("heading", { name: "切換後的3D專案", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".terrain-view")).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => window.appTerrainRemovals))
    .toBe(1);
  await open3d(page);
  await waitForTerrain(page);
  await waitForTerrainIdle(page);
  await page
    .getByRole("button", { name: "所有地區專案", exact: true })
    .click();
  await expect(page.locator(".terrain-view")).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => window.appTerrainRemovals))
    .toBe(2);
  await page.goto(`/#/projects/${data.project.id}`);
  await expect(page.locator("#map")).toBeVisible();
  await expect(page.locator(".terrain-view")).toHaveCount(0);
  await page.waitForTimeout(250);
  expect(errors).toEqual([]);
});

import { test, expect } from "@playwright/test";

// These are intercepted renderer fixtures, never catalog entries shown to users.
const sources = [
  {
    id: "fixture-reference",
    name: "測試參考圖資",
    kind: "thematic",
    type: "xyz",
    url: "https://comparison.invalid/reference/{z}/{x}/{y}.png",
    sourceLabel: "測試來源",
    sourceUrl: "https://comparison.invalid/source",
    dataYears: "日期未提供",
    scale: "測試比例尺",
  },
  {
    id: "fixture-ortho-a",
    name: "測試正射第一期",
    kind: "ortho",
    type: "tilejson",
    tileJSON: {
      tiles: ["https://comparison.invalid/ortho-a/{z}/{x}/{y}.png"],
      bounds: [121.3, 24.55, 121.5, 24.75],
      minzoom: 0,
      maxzoom: 19,
    },
    sourceLabel: "專案測試檔",
    dataYears: "測試期一",
    scale: "來源未提供",
  },
  {
    id: "fixture-ortho-b",
    name: "測試正射第二期",
    kind: "ortho",
    type: "tilejson",
    tileJSON: {
      tiles: ["https://comparison.invalid/ortho-b/{z}/{x}/{y}.png"],
      bounds: [121.3, 24.55, 121.5, 24.75],
      minzoom: 0,
      maxzoom: 19,
    },
    sourceLabel: "專案測試檔",
    dataYears: "測試期二",
    scale: "來源未提供",
  },
];
async function harness(page, sourceList = sources) {
  const component = await page.request.get(
    "/src/components/MapComparison.vue",
    { headers: { Accept: "application/javascript" } },
  );
  expect(
    component.status(),
    "the map comparison renderer exists before exercising its behavior",
  ).toBe(200);
  const controllerSource = await page.request
    .get("/src/composables/useProjectMap.js")
    .then((response) => response.text());
  const vuePath = controllerSource.match(
    /from ["']([^"']*\/vue\.js[^"']*)["']/,
  )[1];
  const leafletPath = controllerSource.match(
    /from ["']([^"']*\/leaflet\.js[^"']*)["']/,
  )[1];
  await page.route("**/__map-comparison", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><head><meta charset="UTF-8"><style>body{margin:0}#stage{position:relative;width:100vw;height:700px}#map{width:100%;height:100%}</style></head><body><div id="stage"><div id="map"></div><div id="tools"></div></div><script type="module">
 import {createApp,h,ref,nextTick} from '${vuePath}';import L from '${leafletPath}';import '/src/styles/index.css';import MapComparison from '/src/components/MapComparison.vue';
 const map=L.map('map',{zoomControl:false,zoomAnimation:false,fadeAnimation:false,zoomSnap:0}).setView([24.67,121.4],15), list=ref(${JSON.stringify(sourceList)}), mounted=ref(true);let uploads=0;
 const app=createApp({render:()=>mounted.value?h(MapComparison,{map,sources:list.value,onClose:()=>mounted.value=false,onUpload:()=>uploads++}):null});app.mount('#tools');
 window.comparisonHarness={map,list,nextTick,get uploads(){return uploads},async destroy(){mounted.value=false;await nextTick()},async dispose(){app.unmount();map.remove()}};
 </script></body></html>`,
    }),
  );
  await page.goto("/__map-comparison");
  await expect
    .poll(() => page.evaluate(() => !!window.comparisonHarness))
    .toBe(true);
}
async function tiles(page, rejectLeft = false) {
  await page.route("https://comparison.invalid/**", (route) => {
    if (rejectLeft && route.request().url().includes("ortho-a/"))
      return route.abort();
    return route.fulfill({
      contentType: "image/png",
      path: "tests/fixtures/comparison-left.png",
    });
  });
}
async function setDivider(slider, value) {
  await slider.evaluate((node, value) => {
    node.value = String(value);
    node.dispatchEvent(new Event("input", { bubbles: true }));
  }, value);
}
async function onScreenClip(page, side) {
  return page.evaluate((side) => {
    const map = window.comparisonHarness.map,
      container = map
        .getPane(`map-comparison-${side}`)
        ?.querySelector(".leaflet-layer");
    if (!container?.style.clipPath) return null;
    const values = container.style.clipPath
      .match(/-?[\d.]+(?=px)/g)
      ?.map(Number);
    if (!values || values.length !== 8) return null;
    const points = Array.from({ length: 4 }, (_, index) =>
      map.layerPointToContainerPoint([
        values[index * 2],
        values[index * 2 + 1],
      ]),
    );
    return {
      minX: Math.min(...points.map((p) => p.x)),
      maxX: Math.max(...points.map((p) => p.x)),
      minY: Math.min(...points.map((p) => p.y)),
      maxY: Math.max(...points.map((p) => p.y)),
      width: map.getSize().x,
      height: map.getSize().y,
    };
  }, side);
}

test("orthophoto comparison uses one Leaflet camera and screen-stable clipping through pan, zoom and resize", async ({
  page,
}) => {
  await tiles(page);
  await harness(page);
  await expect(page.locator(".leaflet-container")).toHaveCount(1);
  await page.getByLabel("比較用途", { exact: true }).selectOption("periods");
  await expect(page.getByLabel("左側來源", { exact: true })).toHaveValue(
    "fixture-ortho-a",
  );
  await expect(page.getByLabel("右側來源", { exact: true })).toHaveValue(
    "fixture-ortho-b",
  );
  await expect
    .poll(() =>
      page
        .locator(".leaflet-map-comparison-left-pane .leaflet-tile-loaded")
        .count(),
    )
    .toBeGreaterThan(0);
  const slider = page.getByRole("slider", {
    name: "圖資比較分隔位置",
    exact: true,
  });
  for (const position of [0, 50, 100]) {
    await setDivider(slider, position);
    await expect
      .poll(async () => {
        const left = await onScreenClip(page, "left"),
          right = await onScreenClip(page, "right");
        return (
          !!left &&
          !!right &&
          Math.abs(left.minX) < 1 &&
          Math.abs(left.maxX - (left.width * position) / 100) < 1 &&
          Math.abs(right.minX - (right.width * position) / 100) < 1 &&
          Math.abs(right.maxX - right.width) < 1
        );
      })
      .toBe(true);
  }
  await setDivider(slider, 50);
  await page.evaluate(() => {
    const map = window.comparisonHarness.map;
    map.panBy([133, -77], { animate: false });
    map.setZoom(15.5);
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() =>
    window.comparisonHarness.map.invalidateSize({ pan: false }),
  );
  await expect
    .poll(async () => {
      const left = await onScreenClip(page, "left");
      return (
        !!left &&
        Math.abs(left.maxX - left.width / 2) < 1 &&
        Math.abs(left.minY) < 1 &&
        Math.abs(left.maxY - left.height) < 1
      );
    })
    .toBe(true);
  await slider.focus();
  await slider.press("Home");
  await expect(slider).toHaveValue("0");
  await slider.press("End");
  await expect(slider).toHaveValue("100");
});

test("missing project orthophotos offer upload instead of silently substituting catalog imagery", async ({
  page,
}) => {
  let tileRequests = 0;
  await page.route("https://comparison.invalid/**", (route) => {
    tileRequests++;
    return route.abort();
  });
  await harness(
    page,
    sources.filter((source) => source.kind === "thematic"),
  );
  await expect(
    page.getByText(/上傳.*正射影像|正射影像.*上傳/).first(),
  ).toBeVisible();
  await expect(page.getByRole("slider")).toHaveCount(0);
  await page.getByRole("button", { name: "上傳正射影像", exact: true }).click();
  expect(await page.evaluate(() => window.comparisonHarness.uploads)).toBe(1);
  expect(tileRequests).toBe(0);
});

test("map comparison reports failed tiles per side and retries without hiding the other source", async ({
  page,
}) => {
  await tiles(page, true);
  await harness(page);
  await expect(page.getByRole("alert")).toContainText(
    /左側.*無法載入|左側.*失敗/,
  );
  await expect
    .poll(() =>
      page
        .locator(".leaflet-map-comparison-right-pane .leaflet-tile-loaded")
        .count(),
    )
    .toBeGreaterThan(0);
  await page.unroute("https://comparison.invalid/**");
  await tiles(page);
  await page
    .getByRole("button", { name: "重新載入左側來源", exact: true })
    .click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect
    .poll(() =>
      page
        .locator(".leaflet-map-comparison-left-pane .leaflet-tile-loaded")
        .count(),
    )
    .toBeGreaterThan(0);
});

test("comparison outside coverage is explicit and exit leaves the original map and empty reusable panes", async ({
  page,
}) => {
  await tiles(page);
  await harness(page);
  await page.evaluate(() =>
    window.comparisonHarness.map.setView([35, 140], 12, { animate: false }),
  );
  await expect(page.getByText(/超出.*範圍/).first()).toBeVisible();
  await page.getByRole("button", { name: "關閉圖資比較", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "圖資比較", exact: true }),
  ).toHaveCount(0);
  expect(
    await page.evaluate(() => {
      const map = window.comparisonHarness.map;
      return (
        map.getContainer().isConnected &&
        !!map.getPane("map-comparison-left") &&
        !!map.getPane("map-comparison-right") &&
        !map.getPane("map-comparison-left").childElementCount &&
        !map.getPane("map-comparison-right").childElementCount
      );
    }),
  ).toBe(true);
});

test("thematic WMS references use their declared CRS and preserve the source request contract", async ({
  page,
}) => {
  const requests = [];
  await page.route("https://comparison.invalid/**", (route) => {
    if (new URL(route.request().url()).pathname === "/wms")
      requests.push(new URL(route.request().url()));
    return route.fulfill({
      contentType: "image/png",
      path: "tests/fixtures/comparison-right.png",
    });
  });
  const reference = {
    ...sources[0],
    type: "wms",
    url: "https://comparison.invalid/wms",
    params: {
      layers: "fixture-layer",
      version: "1.1.1",
      format: "image/png",
      transparent: true,
      crs: "EPSG:4326",
    },
  };
  await harness(page, [reference, ...sources.slice(1)]);
  await expect.poll(() => requests.length).toBeGreaterThan(0);
  const params = Object.fromEntries(
    [...requests[0].searchParams].map(([key, value]) => [
      key.toLowerCase(),
      value,
    ]),
  );
  expect(params.srs).toBe("EPSG:4326");
  expect(params.layers).toBe("fixture-layer");
  expect(params.version).toBe("1.1.1");
  const [west, south, east, north] = params.bbox.split(",").map(Number);
  expect(Math.abs(west)).toBeLessThanOrEqual(180);
  expect(Math.abs(east)).toBeLessThanOrEqual(180);
  expect(Math.abs(south)).toBeLessThanOrEqual(90);
  expect(Math.abs(north)).toBeLessThanOrEqual(90);
});

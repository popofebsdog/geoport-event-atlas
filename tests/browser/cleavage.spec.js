import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
const official = JSON.parse(
  await readFile(
    new URL("../fixtures/geology-cleavage-client.json", import.meta.url),
    "utf8",
  ),
);

const name = "劈理（葉理）位態";
const collection = (features = []) => ({
  type: "FeatureCollection",
  features,
  sourceUrl: "https://www.geologycloud.tw/api/v1/zh-tw/Discontinuity",
  sourceLabel: "地質雲",
  scale: "官方未提供比例尺",
  coverageNote: "目前視窗無資料不表示當地不存在劈理。",
});
const point = (id, coordinates, direction, angle, code = "D303") => ({
  type: "Feature",
  id,
  geometry: { type: "Point", coordinates },
  properties: { code, name: "<img src=x onerror=alert(1)>", direction, angle },
});
async function harness(page, ignoreFirstAbort = false) {
  const source = await (
    await page.request.get("/src/composables/useProjectMap.js")
  ).text();
  const vue = source.match(/from ["']([^"']*\/vue\.js[^"']*)["']/)[1];
  await page.addInitScript((ignoreFirstAbort) => {
    window.abortedCleavage = 0;
    const original = window.fetch;
    let calls = 0;
    window.fetch = (input, options) => {
      if (String(input).includes("/geology/cleavage?")) {
        options?.signal?.addEventListener(
          "abort",
          () => window.abortedCleavage++,
          { once: true },
        );
        if (ignoreFirstAbort && ++calls === 1)
          options = { ...options, signal: undefined };
      }
      return original(input, options);
    };
  }, ignoreFirstAbort);
  await page.route("https://**/*", (route) => route.abort());
  await page.route("**/__cleavage", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}#map{width:900px;height:650px}</style></head><body><div id="map"></div><div id="tools"></div><script type="module">
    import {createApp,h,ref} from '${vue}';import L from '/node_modules/.vite/deps/leaflet.js';import '/src/styles/index.css';
    import {useMapLayers} from '/src/composables/useMapLayers.js';import MapLayers from '/src/components/MapLayers.vue';
    const map=L.map('map',{zoomAnimation:false,fadeAnimation:false}).setView([24.17,121.31],13);const layers=useMapLayers();layers.attach(map);const terrainMode=ref('2d');
    const app=createApp({setup:()=>()=>h(MapLayers,{externalLayers:layers.externalLayers.value,terrainMode:terrainMode.value,onToggleExternal:layers.toggleExternalLayer,onOpacityExternal:layers.setExternalOpacity,onRetryExternal:layers.retryExternalLayer})});app.mount('#tools');
    window.harness={map,layers,terrainMode,destroy(){app.unmount();layers.detach();map.remove();}};
    </script></body></html>`,
    }),
  );
  await page.goto("/__cleavage");
  await expect.poll(() => page.evaluate(() => !!window.harness)).toBe(true);
  await page.getByRole("button", { name: "地圖圖層", exact: true }).click();
}
const toggle = (page) =>
  page.getByRole("checkbox", { name: `顯示${name}圖層`, exact: true });
const fulfill = (route, data, status = 200) =>
  route.fulfill({
    status,
    contentType: "application/json",
    headers: { "Access-Control-Allow-Origin": "*" },
    body: JSON.stringify(data),
  });

test("independent cleavage symbols show direction, safe tooltip, opacity, empty and error recovery", async ({
  page,
}) => {
  let mode = "data",
    calls = [];
  await page.route("**/api/geology/cleavage?*", (route) => {
    calls.push(new URL(route.request().url()));
    return mode === "error"
      ? fulfill(route, { error: "官方劈理來源暫時無法使用" }, 502)
      : fulfill(
          route,
          collection(
            mode === "data"
              ? [
                  ...official.features.map((feature) => ({
                    ...feature,
                    properties: {
                      ...feature.properties,
                      name: "<img src=x onerror=alert(1)>",
                    },
                  })),
                  point(3, [121.4, 24.1], 30, 20, "D301"),
                ]
              : [],
          ),
        );
  });
  await harness(page);
  await toggle(page).check();
  await expect(page.locator(".cleavage-marker")).toHaveCount(2);
  await expect(
    page.getByRole("checkbox", {
      name: "顯示不連續面位態與傾角圖層",
      exact: true,
    }),
  ).not.toBeChecked();
  await expect(
    page.getByText("目前視窗 2 筆劈理（葉理）位態", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: `${name}來源`, exact: true }),
  ).toHaveAttribute(
    "href",
    "https://www.geologycloud.tw/api/v1/zh-tw/Discontinuity",
  );
  await expect(
    page.locator('.cleavage-marker [data-direction="110"]'),
  ).toHaveCount(1);
  await expect(page.locator(".layer-popover").getByRole("slider")).toHaveCount(
    0,
  );
  await page.evaluate(() =>
    window.harness.layers.setExternalOpacity("cleavage", 0.4),
  );
  await expect(page.locator(".cleavage-marker").first()).toHaveCSS(
    "opacity",
    "0.4",
  );
  await page.getByRole("button", { name: "地圖圖層", exact: true }).click();
  await page.locator(".cleavage-marker").first().hover();
  await expect(page.locator(".leaflet-tooltip")).toContainText("110°");
  await expect(page.locator(".leaflet-tooltip")).toContainText("44°");
  await expect(page.locator(".leaflet-tooltip img")).toHaveCount(0);
  mode = "empty";
  await page.evaluate(() =>
    window.harness.map.setView([24.67, 121.41], 14, { animate: false }),
  );
  await expect.poll(() => calls.length).toBe(2);
  expect(Number(calls[1].searchParams.get("south"))).toBeGreaterThan(24.6);
  await expect(page.locator(".cleavage-marker")).toHaveCount(0);
  await page.getByRole("button", { name: "地圖圖層", exact: true }).click();
  await expect(
    page.getByText("目前視窗沒有官方劈理（葉理）位態資料", { exact: true }),
  ).toBeVisible();
  mode = "error";
  await page.evaluate(() =>
    window.harness.layers.retryExternalLayer("cleavage"),
  );
  await expect(page.getByRole("alert")).toContainText("官方劈理");
  mode = "data";
  await page
    .getByRole("button", { name: `重新載入${name}`, exact: true })
    .click();
  await expect(page.locator(".cleavage-marker")).toHaveCount(2);
  await page.evaluate(() => (window.harness.terrainMode.value = "3d"));
  await page.getByRole("button", { name: "地圖圖層", exact: true }).click();
  await expect(toggle(page)).toBeDisabled();
  await page.evaluate(() => window.harness.destroy());
  await expect(page.locator(".cleavage-marker,.leaflet-tooltip")).toHaveCount(
    0,
  );
});

test("live official cleavage renders actual points and reports an empty Daman viewport", async ({
  page,
}) => {
  test.skip(
    process.env.ATLAS_LIVE_CLEAVAGE !== "1",
    "Explicit official-source verification against a local API on 8794",
  );
  test.setTimeout(60000);
  // A fulfilled harness document has no remote address; Chromium requires an
  // explicit local-network grant for its genuinely running localhost API.
  await page.context().grantPermissions(["local-network-access"]);
  page.on("requestfailed", (request) => {
    if (request.url().includes("/geology/cleavage"))
      console.log(
        "CLEAVAGE REQUEST FAILED",
        request.url(),
        request.failure()?.errorText,
      );
  });
  page.on("console", (message) => {
    if (message.type() === "error")
      console.log("LIVE BROWSER ERROR", message.text());
  });
  await harness(page);
  await page.evaluate(() =>
    window.harness.map.fitBounds(
      [
        [24, 121.3],
        [24.2, 121.5],
      ],
      { animate: false },
    ),
  );
  await toggle(page).check();
  await expect
    .poll(() => page.locator(".cleavage-marker").count(), { timeout: 25000 })
    .toBeGreaterThan(0);
  const count = await page.locator(".cleavage-marker").count();
  await expect(page.locator(".cleavage-marker").first()).toHaveAttribute(
    "title",
    /D303.*Direct.*Angle/,
  );
  await page.screenshot({ path: ".local/cleavage-live.png" });
  await page.evaluate(() =>
    window.harness.map.setView([24.67, 121.41], 14, { animate: false }),
  );
  await expect(
    page.getByText("目前視窗沒有官方劈理（葉理）位態資料", { exact: true }),
  ).toBeVisible({ timeout: 25000 });
  await expect(page.locator(".cleavage-marker")).toHaveCount(0);
  await page.screenshot({ path: ".local/cleavage-live-daman-empty.png" });
  console.log(
    "LIVE CLEAVAGE",
    JSON.stringify({
      count,
      source: "https://www.geologycloud.tw/api/v1/zh-tw/Discontinuity",
      damanEmpty: true,
    }),
  );
});

test("a transport ignoring abort cannot restore stale cleavage after a newer viewport", async ({
  page,
}) => {
  let release;
  const gate = new Promise((resolve) => (release = resolve)),
    pending = [];
  let calls = 0;
  await page.route("**/api/geology/cleavage?*", async (route) => {
    const index = ++calls;
    pending.push(route);
    if (index === 1) await gate;
    await fulfill(
      route,
      collection(index === 1 ? official.features : []),
    ).catch(() => {});
  });
  try {
    await harness(page, true);
    await toggle(page).check();
    await expect.poll(() => calls).toBe(1);
    await page.evaluate(() =>
      window.harness.map.panTo([24.11, 121.41], { animate: false }),
    );
    await expect.poll(() => calls).toBe(2);
    await expect(
      page.getByText("目前視窗沒有官方劈理（葉理）位態資料", { exact: true }),
    ).toBeVisible();
    const late = page.waitForResponse(
      (response) => response.url() === pending[0].request().url(),
    );
    release();
    await (await late).finished();
    await page.evaluate(() => new Promise(requestAnimationFrame));
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            window.harness.layers.externalLayers.value.find(
              (layer) => layer.id === "cleavage",
            ).loading,
        ),
      )
      .toBe(false);
    await expect(page.locator(".cleavage-marker")).toHaveCount(0);
  } finally {
    release();
    await Promise.all(pending.map((route) => route.abort().catch(() => {})));
  }
});

test("panning, rapid toggles and detach abort requests and reject late viewport responses", async ({
  page,
}) => {
  let release;
  const gate = new Promise((resolve) => (release = resolve)),
    pending = [];
  let calls = 0;
  await page.route("**/api/geology/cleavage?*", async (route) => {
    const index = ++calls;
    pending.push(route);
    if (index === 1 || index >= 3) await gate;
    await fulfill(
      route,
      collection(index === 1 ? [point("stale", [121.4, 24.1], 0, 80)] : []),
    ).catch(() => {});
  });
  try {
    await harness(page);
    await toggle(page).check();
    await expect.poll(() => calls).toBe(1);
    await page.evaluate(() =>
      window.harness.map.panTo([24.11, 121.41], { animate: false }),
    );
    await expect.poll(() => calls).toBe(2);
    await expect
      .poll(() => page.evaluate(() => window.abortedCleavage))
      .toBeGreaterThanOrEqual(1);
    await expect(
      page.getByText("目前視窗沒有官方劈理（葉理）位態資料", { exact: true }),
    ).toBeVisible();
    await toggle(page).uncheck();
    await toggle(page).check();
    await expect.poll(() => calls).toBe(3);
    await toggle(page).uncheck();
    await expect
      .poll(() => page.evaluate(() => window.abortedCleavage))
      .toBeGreaterThanOrEqual(2);
    await toggle(page).check();
    await expect.poll(() => calls).toBe(4);
    await page.evaluate(() => window.harness.destroy());
    await expect
      .poll(() => page.evaluate(() => window.abortedCleavage))
      .toBeGreaterThanOrEqual(3);
    release();
    await Promise.all(pending.map((route) => route.abort().catch(() => {})));
    await expect(page.locator(".cleavage-marker")).toHaveCount(0);
  } finally {
    release();
    await Promise.all(pending.map((route) => route.abort().catch(() => {})));
  }
});

test("a pending cleavage request times out and retry has a fresh deadline without AbortSignal.any", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(AbortSignal, "any", {
      value: undefined,
      configurable: true,
    }),
  );
  await page.clock.install();
  let release;
  const gate = new Promise((resolve) => (release = resolve)),
    pending = [];
  let calls = 0;
  await page.route("**/api/geology/cleavage?*", async (route) => {
    calls++;
    pending.push(route);
    await gate;
    await route.abort().catch(() => {});
  });
  try {
    await harness(page);
    await toggle(page).check();
    await expect.poll(() => calls).toBe(1);
    await page.clock.fastForward(16000);
    await expect(page.getByRole("alert")).toContainText("劈理");
    await page
      .getByRole("button", { name: `重新載入${name}`, exact: true })
      .click();
    await expect.poll(() => calls).toBe(2);
    await expect(page.getByRole("alert")).toHaveCount(0);
    await page.clock.fastForward(16000);
    await expect(page.getByRole("alert")).toContainText("劈理");
  } finally {
    release();
    await Promise.all(pending.map((route) => route.abort().catch(() => {})));
  }
});

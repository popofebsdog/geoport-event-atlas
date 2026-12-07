import { test, expect } from "@playwright/test";
// Standalone map harness: no database or server state, real Leaflet/Vue lifecycles.
async function mapHarness(page) {
  const source = await (
    await page.request.get("/src/composables/useProjectMap.js")
  ).text();
  const vuePath = source.match(/from ["']([^"']*\/vue\.js[^"']*)["']/)[1];
  await page.route("https://**/*", (route) => route.abort());
  await page.route("**/__map-context", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><head><meta charset="UTF-8"><style>body{margin:0}#map{height:650px;width:950px}</style></head><body><div id="map"></div><div id="tools"></div><script type="module">
 import {ref,createApp,h,effectScope,nextTick} from '${vuePath}';
 import '/src/styles/index.css';
 import {useProjectMap} from '/src/composables/useProjectMap.js';
 import MapLayers from '/src/components/MapLayers.vue';
 const selected=ref({id:1,lat:24.67,lng:121.41}),selectedId=ref(1),annotationDrawing=ref(false),focusedEventId=ref(1),showAllNames=ref(false),followAnnotations=ref(false),terrainMode=ref('2d'),hiddenFeatureIds=ref(new Set());
 const events=ref([{id:1,title:'第一筆事件',record_kind:'event',lat:24.67,lng:121.41},{id:2,title:'共用調查',record_kind:'survey',lat:24.67,lng:121.41},{id:3,title:'獨立模擬',record_kind:'simulation',lat:24.671,lng:121.411},{id:4,title:'研判結果',record_kind:'research',lat:24.672,lng:121.412}]);
 const scope=effectScope();let controller;const picked=[];
 scope.run(()=>{controller=useProjectMap({selected,selectedId,visibleEvents:events,annotationDrawing,focusedEventId,showAllNames,onEvent:e=>{focusedEventId.value=e.id;picked.push(e.id)},onPick:()=>{},onFit:()=>{}})});
 controller.setup();controller.mapRef.value.setView([24.67,121.41],15);
 const app=createApp({setup:()=>()=>h('div',[h('label',[h('input',{type:'checkbox','aria-label':'顯示所有名稱',checked:showAllNames.value,onChange:event=>showAllNames.value=event.target.checked}),'顯示所有名稱']),h(MapLayers,{modelValue:controller.baseMap.value,annotations:true,annotationsOpen:false,showAnnotations:true,count:2,eventCount:4,externalLayers:controller.externalLayers.value,showAllNames:showAllNames.value,followAnnotations:followAnnotations.value,terrainMode:terrainMode.value,features:[{id:'a',name:'範圍甲'},{id:'b',name:'路線乙'}],hiddenFeatureIds:hiddenFeatureIds.value,'onUpdate:showAllNames':v=>showAllNames.value=v,'onUpdate:followAnnotations':v=>followAnnotations.value=v,'onUpdate:terrainMode':v=>terrainMode.value=v,'onToggle-feature':({id,visible})=>{const next=new Set(hiddenFeatureIds.value);visible?next.delete(id):next.add(id);hiddenFeatureIds.value=next},onToggleExternal:(id,enabled)=>controller.toggleExternalLayer(id,enabled),onOpacityExternal:(id,opacity)=>controller.setExternalOpacity(id,opacity),onRetryExternal:id=>controller.retryExternalLayer(id)})])});app.mount('#tools');
 window.harness={controller,events,focusedEventId,showAllNames,terrainMode,picked,nextTick,destroy(){app.unmount();controller.destroy();scope.stop();}};
 </script></body></html>`,
    }),
  );
  await page.goto("/__map-context");
  await expect.poll(() => page.evaluate(() => !!window.harness)).toBe(true);
}

test("default names stay on hover, shared points prefer focused records, and all names remain explicit", async ({ page }) => {
  await mapHarness(page);
  await expect(page.locator(".leaflet-tooltip")).toHaveCount(0);
  await page.getByTitle("事件群組：2 筆", { exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.harness.picked)).toEqual([1]);
  await expect(page.locator(".leaflet-popup")).toHaveCount(0);
  await page.mouse.move(1000, 800);
  await expect(page.locator(".leaflet-tooltip")).toHaveCount(0);
  await page.evaluate(() => { window.harness.focusedEventId.value = 2; });
  await page.getByTitle("事件群組：2 筆", { exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.harness.picked)).toEqual([1, 2]);
  await page.evaluate(() => { window.harness.focusedEventId.value = 3; });
  await page.getByTitle("事件群組：2 筆", { exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.harness.picked)).toEqual([1, 2, 1]);
  await page.getByRole("checkbox", { name: "顯示所有名稱", exact: true }).check();
  await expect(page.locator(".leaflet-tooltip .map-label-link")).toHaveCount(4);
  await page.getByRole("checkbox", { name: "顯示所有名稱", exact: true }).uncheck();
  await page.mouse.move(1000, 800);
  await expect(page.locator(".leaflet-tooltip")).toHaveCount(0);
  await page.getByTitle("事件：獨立模擬", { exact: true }).hover();
  await expect(page.locator(".leaflet-tooltip")).toHaveCount(1);
  await expect(page.locator(".leaflet-tooltip")).toContainText("獨立模擬");
});

test("record shapes, north indicator, fractional zoom and destruction are real map behavior", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await mapHarness(page);
  await expect(
    page.locator('.event-pin[data-record-kind="simulation"]'),
  ).toHaveAttribute("data-shape", "diamond");
  await expect(
    page.locator('.event-pin[data-record-kind="research"]'),
  ).toHaveAttribute("data-shape", "triangle");
  await expect(page.getByLabel("指北針", { exact: true })).toBeVisible();
  const beforeScale = await page
    .locator(".leaflet-control-scale-line")
    .evaluate((node) => node.clientWidth);
  await page.evaluate(() => {
    const map = window.harness.controller.mapRef.value;
    map.zoomIn();
  });
  await expect
    .poll(() =>
      page.evaluate(() => window.harness.controller.mapRef.value.getZoom()),
    )
    .toBe(15.25);
  await expect
    .poll(() =>
      page
        .locator(".leaflet-control-scale-line")
        .evaluate((node) => node.clientWidth),
    )
    .not.toBe(beforeScale);
  await page.evaluate(() => {
    const h = window.harness;
    h.controller.mapRef.value.flyTo([24.68, 121.42], 15.5, { duration: 1 });
    h.destroy();
  });
  await page.waitForTimeout(1200);
  expect(errors).toEqual([]);
});

test("layer controls expose per-annotation visibility, independent views and actual source settings", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mapHarness(page);
  await page.getByRole("button", { name: "地圖圖層", exact: true }).click();
  await page.getByRole("tab", { name: "標註", exact: true }).click();
  await page
    .getByRole("checkbox", { name: "顯示標註：範圍甲", exact: true })
    .uncheck();
  await expect(
    page.getByRole("checkbox", { name: "顯示標註：路線乙", exact: true }),
  ).toBeChecked();
  await page
    .getByRole("checkbox", { name: "地圖跟隨標註", exact: true })
    .check();
  await page.getByRole("button", { name: "地圖底圖", exact: true }).click();
  await page.getByRole("radio", { name: "3D地形", exact: true }).click();
  await page.getByRole("button", { name: "地圖圖層", exact: true }).click();
  await page.getByRole("tab", { name: "地質資料", exact: true }).click();
  await expect(
    page.getByRole("checkbox", { name: "顯示地質圖圖層", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByText("地質與等高線請切回2D檢視", { exact: true }),
  ).toBeVisible();
  const layers = await page.evaluate(() =>
    window.harness.controller.externalLayers.value.map(({ id, params }) => ({
      id,
      params,
    })),
  );
  expect(layers.find((l) => l.id === "contours").params.layers).toBe(
    "MOI_CONTOUR_2",
  );
  expect(layers.find((l) => l.id === "fault").params.layers).toBe(
    "WMS/50K_Geomap_fault",
  );
});

test("viewport legend ignores late replies, exposes empty/error/retry and stops after detach", async ({
  page,
}) => {
  let calls = 0,
    releaseFirst;
  const first = new Promise((resolve) => (releaseFirst = resolve));
  const pending = [];
  await page.route("**/api/geology/legend?*", async (route) => {
    const index = ++calls;
    pending.push(route);
    if (index === 1) await first;
    await route
      .fulfill({
        contentType: "application/json",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: JSON.stringify({
          items:
            index === 1
              ? [
                  {
                    name: "舊視窗地層",
                    code: "old",
                    age: "舊",
                    imageUrl: "https://geomap.gsmma.gov.tw/test.png",
                  },
                ]
              : [],
          sourceUrl: "https://geomap.gsmma.gov.tw/gsb108-1/list_service.cfm",
          scale: "1:50,000",
        }),
      })
      .catch(() => {});
  });
  try {
    await mapHarness(page);
    await page.getByRole("button", { name: "地圖圖層", exact: true }).click();
    await page.getByRole("tab", { name: "地質資料", exact: true }).click();
    await page
      .getByRole("checkbox", { name: "顯示地質圖圖層", exact: true })
      .check();
    await expect.poll(() => calls).toBe(1);
    await page.evaluate(() =>
      window.harness.controller.mapRef.value.panTo([24.69, 121.43], {
        animate: false,
      }),
    );
    await expect.poll(() => calls).toBe(2);
    await expect(
      page.getByText("目前視窗沒有官方五萬分之一地層圖例", { exact: true }),
    ).toBeVisible();
    releaseFirst();
    await page.waitForTimeout(100);
    await expect(page.getByText("舊視窗地層", { exact: false })).toHaveCount(0);
    await page.unroute("**/api/geology/legend?*");
    await page.route("**/api/geology/legend?*", (route) =>
      route.fulfill({
        status: 502,
        contentType: "application/json",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: JSON.stringify({ error: "官方來源暫時無法使用" }),
      }),
    );
    await page
      .getByRole("button", { name: "重新取得地層圖例", exact: true })
      .click();
    await expect(page.locator('.geology-legend [role="alert"]')).toContainText(
      "官方來源暫時無法使用",
    );
    await page.evaluate(() => window.harness.destroy());
    expect(await page.locator(".geology-legend").count()).toBe(0);
  } finally {
    releaseFirst();
    await Promise.all(pending.map((route) => route.abort().catch(() => {})));
  }
});


test("native Leaflet zoom controls retain readable light and dark contrast including hover", async ({ page }) => {
  await mapHarness(page);
  for (const theme of ["light", "dark"]) {
    await page.evaluate((theme) => { document.documentElement.dataset.theme = theme; }, theme);
    for (const name of ["Zoom in", "Zoom out"]) {
      const control = page.getByRole("button", { name, exact: true });
      for (const hovered of [false, true]) {
        if (hovered) await control.hover(); else await page.mouse.move(1000, 800);
        const detail = await control.evaluate((node) => {
          const style = getComputedStyle(node);
          const luminance = (value) => {
            const rgb = value.match(/\d+(?:\.\d+)?/g).slice(0, 3).map(Number).map((n) => n / 255).map((n) => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4);
            return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
          };
          const a = luminance(style.color), b = luminance(style.backgroundColor);
          return { color: style.color, background: style.backgroundColor, contrast: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) };
        });
        console.log("ZOOM CONTROL CONTRAST", theme, name, hovered, detail);
        expect(detail.contrast).toBeGreaterThanOrEqual(4.5);
      }
    }
  }
});

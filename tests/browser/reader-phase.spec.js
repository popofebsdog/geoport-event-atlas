import { test, expect } from "@playwright/test";
import { readRecord } from "./support/records";

test("Reader helper waits for a real camera completion delayed by a blocked animation frame", async ({
  page,
}, testInfo) => {
  const source = await (
    await page.request.get("/src/composables/useProjectMap.js")
  ).text();
  const leaflet = source.match(/from ["']([^"']*\/leaflet\.js[^"']*)["']/)[1];
  await page.route("**/src/main.js*", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body:
        `import __L from '${leaflet}';
const __fly = __L.Map.prototype.flyTo;
let blocked = false;
__L.Map.prototype.flyTo = function(point, zoom, options) {
  if (blocked) return __fly.call(this, point, zoom, options);
  blocked = true;
  const map = this, started = performance.now();
  const trace = window.readerPhaseTrace = { target: {lat:point.lat, lng:point.lng}, zoom, events:[] };
  const log = (type, extra={}) => trace.events.push({type, elapsed:performance.now()-started, ...extra});
  const moved = () => {
    const pixelError = map.latLngToContainerPoint(point).distanceTo(map.getSize().divideBy(2));
    const zoomError = Math.abs(map.getZoom() - zoom);
    log('moveend', {pixelError, zoomError});
    if (pixelError <= 1 && zoomError < .001) { trace.arrived = true; map.off('moveend', moved); }
  };
  log('flyTo-start');
  const observer = new MutationObserver(() => {
    const header = document.querySelector('.reader-dialog header h2');
    if (trace.arrived && header) { log('reader-header', { title:header.textContent }); observer.disconnect(); }
  });
  observer.observe(document.getElementById('app'), {childList:true, subtree:true, characterData:true});
  map.on('moveend', moved);
  requestAnimationFrame(() => {
    log('blocked-start');
    const until = performance.now() + 6000;
    while (performance.now() < until) {}
    log('blocked-end');
  });
  return __fly.call(this, point, zoom, options);
};\n` + (await response.text()),
    });
  });
  await page.route("https://**/*", (route) => route.abort());
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({
      json: {
        items:
          path === "/api/projects"
            ? [
                {
                  id: "reader-phase",
                  name: "閱讀完成階段驗收",
                  lat: 24.67,
                  lng: 121.4,
                },
              ]
            : path.endsWith("/events")
              ? [
                  {
                    id: "phase-record",
                    project_id: "reader-phase",
                    title: "定位完成才讀取",
                    record_kind: "event",
                    category: "other",
                    description: "公開相機到達後才提交Reader。",
                    occurred_at: "2026-12-03",
                    date_precision: "date",
                    lat: 24.69,
                    lng: 121.42,
                    photos: [],
                  },
                ]
              : [],
        next: null,
      },
    });
  });
  await page.goto("/#/projects/reader-phase");
  try {
    const reader = await readRecord(page, "定位完成才讀取");
    await expect(reader.locator("header h2")).toHaveText("定位完成才讀取");
    await expect(reader).toHaveAttribute("aria-busy", "false");
    const trace = await page.evaluate(() => window.readerPhaseTrace);
    expect(trace.arrived).toBe(true);
    const end = trace.events.find((event) => event.type === "blocked-end");
    expect(end.elapsed).toBeGreaterThanOrEqual(6000);
    const arrival = trace.events.find(
      (event) =>
        event.type === "moveend" &&
        event.pixelError <= 1 &&
        event.zoomError < 0.001,
    );
    expect(arrival.elapsed).toBeGreaterThanOrEqual(end.elapsed);
  } finally {
    const diagnostic = await page.evaluate(() => ({
      trace: window.readerPhaseTrace,
      readerBusy: document
        .querySelector(".reader-dialog")
        ?.getAttribute("aria-busy"),
      header:
        document.querySelector(".reader-dialog header h2")?.textContent || "",
      status:
        document.querySelector('.reader-dialog [role="status"]')?.textContent ||
        "",
    }));
    console.log("READER_PHASE", JSON.stringify(diagnostic));
    await testInfo.attach("reader-phase", {
      body: Buffer.from(JSON.stringify(diagnostic, null, 2)),
      contentType: "application/json",
    });
  }
});

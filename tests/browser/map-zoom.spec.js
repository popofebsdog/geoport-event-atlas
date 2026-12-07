import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
const image = await readFile(
  new URL("../fixtures/terrain-dem-fixture.png", import.meta.url),
);
const official = JSON.parse(
  await readFile(
    new URL("../fixtures/geology-cleavage-client.json", import.meta.url),
    "utf8",
  ),
);
async function harness(page) {
  const source = await (
      await page.request.get("/src/composables/useProjectMap.js")
    ).text(),
    vue = source.match(/from ["']([^"']*\/vue\.js[^"']*)["']/)[1];
  await page.route("**/__map-zoom", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}#map{height:650px;width:950px}</style></head><body><div id="map"></div><script type="module">
  import{ref,effectScope}from '${vue}';import'/src/styles/index.css';import{useProjectMap}from'/src/composables/useProjectMap.js';const scope=effectScope();let controller;
  const events=ref([{id:'one',title:'縮放中的事件',record_kind:'event',lat:24.67,lng:121.41}]);scope.run(()=>controller=useProjectMap({selected:ref({id:'project',lat:24.67,lng:121.41}),selectedId:ref('project'),visibleEvents:events,annotationDrawing:ref(false),focusedEventId:ref('one'),onEvent:()=>{},onPick:()=>{},onFit:()=>{}}));controller.setup();const map=controller.mapRef.value;map.setView([24.67,121.41],14.25,{animate:false});
  const state={controller,map,scope,ends:0,events,old:[]};map.on('zoomend',()=>state.ends++);window.zoomHarness=state;
  </script></body></html>`,
    }),
  );
  await page.goto("/__map-zoom");
  await expect.poll(() => page.evaluate(() => !!window.zoomHarness)).toBe(true);
}
function visibleTiles() {
  const bounds = document.querySelector("#map").getBoundingClientRect();
  return [...document.querySelectorAll("#map .leaflet-tile-loaded")].filter(
    (tile) => {
      const b = tile.getBoundingClientRect();
      return (
        tile.complete &&
        tile.naturalWidth > 0 &&
        b.width > 0 &&
        getComputedStyle(tile).visibility === "visible" &&
        b.right > bounds.left &&
        b.left < bounds.right &&
        b.bottom > bounds.top &&
        b.top < bounds.bottom
      );
    },
  ).length;
}
for (const wheel of [false, true])
  test(`${wheel ? "wheel" : "button"} zoom retains the painted parent tiles while the next raster level is pending`, async ({
    page,
  }) => {
    let hold = false,
      release;
    const gate = new Promise((resolve) => (release = resolve)),
      routes = [];
    await page.route("**/services.arcgisonline.com/**", async (route) => {
      routes.push(route);
      if (hold) await gate;
      await route
        .fulfill({ contentType: "image/png", body: image })
        .catch(() => {});
    });
    await page.route("**/mapagent.fcgi?*", async (route) => {
      routes.push(route);
      if (hold) await gate;
      await route
        .fulfill({ contentType: "image/png", body: image })
        .catch(() => {});
    });
    try {
      await harness(page);
      await expect.poll(() => page.evaluate(visibleTiles)).toBeGreaterThan(0);
      if (!wheel) {
        await page.evaluate(() =>
          window.zoomHarness.controller.toggleExternalLayer("fault", true),
        );
        await expect
          .poll(() =>
            page
              .locator(".leaflet-external-data-pane .leaflet-tile-loaded")
              .count(),
          )
          .toBeGreaterThan(0);
      }
      await page.evaluate(() => {
        window.zoomHarness.old = [
          ...document.querySelectorAll(
            ".leaflet-tile-pane .leaflet-tile-loaded",
          ),
        ];
        window.zoomHarness.oldOverlay = [
          ...document.querySelectorAll(
            ".leaflet-external-data-pane .leaflet-tile-loaded",
          ),
        ];
        window.zoomHarness.marker = document.querySelector(".event-pin");
      });
      hold = true;
      if (wheel) {
        await page.mouse.move(400, 220);
        await page.mouse.wheel(0, -140);
      } else
        await page
          .getByRole("button", { name: "Zoom in", exact: true })
          .click();
      await expect
        .poll(() => page.evaluate(() => window.zoomHarness.ends))
        .toBe(1);
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              window.zoomHarness.old.filter((tile) => tile.isConnected).length,
          ),
        )
        .toBeGreaterThan(0);
      if (!wheel)
        await expect
          .poll(() =>
            page.evaluate(
              () =>
                window.zoomHarness.oldOverlay.filter((tile) => tile.isConnected)
                  .length,
            ),
          )
          .toBeGreaterThan(0);
      expect(
        await page.evaluate(() => window.zoomHarness.marker.isConnected),
      ).toBe(true);
      await expect.poll(() => page.evaluate(visibleTiles)).toBeGreaterThan(0);
      await expect(
        page.getByTitle("事件：縮放中的事件", { exact: true }),
      ).toBeVisible();
    } finally {
      release();
      await Promise.all(routes.map((route) => route.abort().catch(() => {})));
    }
  });

test("cleavage keeps existing official points during zoom and reconciles the next viewport without replacing unchanged symbols", async ({
  page,
}) => {
  let calls = 0,
    release;
  const gate = new Promise((resolve) => (release = resolve)),
    routes = [];
  await page.route("**/services.arcgisonline.com/**", (route) =>
    route.fulfill({ contentType: "image/png", body: image }),
  );
  await page.route("**/api/geology/cleavage?*", async (route) => {
    routes.push(route);
    if (++calls > 1) await gate;
    await route
      .fulfill({
        contentType: "application/json",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: JSON.stringify({
          type: "FeatureCollection",
          features: official.features,
        }),
      })
      .catch(() => {});
  });
  try {
    await harness(page);
    await page.evaluate(() => {
      const h = window.zoomHarness;
      h.map.setView([24.1776, 121.3041], 14.25, { animate: false });
      h.controller.toggleExternalLayer("cleavage", true);
    });
    await expect(page.locator(".cleavage-marker")).toHaveCount(2);
    await page.evaluate(() => {
      window.beforeCleavage = document.querySelector(".cleavage-marker");
      window.zoomHarness.ends = 0;
    });
    await page.getByRole("button", { name: "Zoom in", exact: true }).click();
    await expect.poll(() => calls).toBe(2);
    expect(await page.evaluate(() => window.beforeCleavage.isConnected)).toBe(
      true,
    );
    release();
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            window.zoomHarness.controller.externalLayers.value.find(
              (layer) => layer.id === "cleavage",
            ).data.loaded,
        ),
      )
      .toBe(true);
    expect(await page.evaluate(() => window.beforeCleavage.isConnected)).toBe(
      true,
    );
    await page.evaluate(() =>
      window.zoomHarness.controller.toggleExternalLayer("cleavage", false),
    );
    await expect(page.locator(".cleavage-marker")).toHaveCount(0);
  } finally {
    release();
    await Promise.all(routes.map((route) => route.abort().catch(() => {})));
  }
});

test("destroy and immediate remount during animated zoom releases old callbacks and tooltips", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/services.arcgisonline.com/**", (route) =>
    route.fulfill({ contentType: "image/png", body: image }),
  );
  await harness(page);
  await expect.poll(() => page.evaluate(visibleTiles)).toBeGreaterThan(0);
  await page.getByTitle("事件：縮放中的事件", { exact: true }).hover();
  await expect(page.locator(".leaflet-tooltip .map-label-link")).toHaveCount(1);
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        const h = window.zoomHarness;
        h.map.once("zoomanim", () =>
          requestAnimationFrame(() => {
            h.controller.destroy();
            const old = document.querySelector("#map");
            old.replaceWith(old.cloneNode(false));
            h.controller.setup();
            h.controller.mapRef.value.setView([24.68, 121.42], 14, {
              animate: false,
            });
            resolve();
          }),
        );
        h.map.zoomIn();
      }),
  );
  // Leaflet 1.9's fallback transition callback runs after 250 ms, even without
  // a native transitionend. Verify it cannot act on the removed instance.
  await page.waitForTimeout(350);
  await expect(page.locator("#map")).toHaveClass(/leaflet-container/);
  await expect.poll(() => page.evaluate(visibleTiles)).toBeGreaterThan(0);
  await expect(page.locator(".leaflet-tooltip .map-label-link")).toHaveCount(0);
  expect(errors).toEqual([]);
  await page.evaluate(() => {
    window.zoomHarness.controller.destroy();
    window.zoomHarness.scope.stop();
  });
});

test("native satellite zoom keeps imagery painted without a blank frame at the raster boundary", async ({
  page,
}) => {
  test.skip(
    process.env.ATLAS_LIVE_MAP_ZOOM !== "1",
    "Explicit native public imagery check; deterministic pending-level cases run normally",
  );
  await harness(page);
  await expect
    .poll(() => page.evaluate(visibleTiles), { timeout: 25000 })
    .toBeGreaterThan(0);
  await page.evaluate(() => {
    window.zoomSamples = [];
    const end = performance.now() + 900;
    const sample = () => {
      window.zoomSamples.push(
        document.querySelectorAll("#map .leaflet-tile-loaded").length,
      );
      if (performance.now() < end) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await page.waitForTimeout(950);
  const detail = await page.evaluate(() => ({
    frames: window.zoomSamples.length,
    blank: window.zoomSamples.filter((count) => count === 0).length,
    zoom: window.zoomHarness.map.getZoom(),
  }));
  console.log("NATIVE ZOOM FRAMES", detail);
  expect(detail.blank).toBe(0);
  expect(detail.frames).toBeGreaterThan(5);
});

for (const wheel of [false, true])
  test(`consecutive small ${wheel ? "wheel" : "button"} inputs stay responsive instead of being discarded by a full-level transition`, async ({
    page,
  }) => {
    let requests = 0;
    page.on("request", (request) => {
      if (request.url().includes("services.arcgisonline.com")) requests++;
    });
    await page.route("**/services.arcgisonline.com/**", (route) =>
      route.fulfill({ contentType: "image/png", body: image }),
    );
    await harness(page);
    await expect.poll(() => page.evaluate(visibleTiles)).toBeGreaterThan(0);
    const initial = await page.evaluate(() => {
      const h = window.zoomHarness;
      h.inputTrace = {
        start: performance.now(),
        events: [],
        frames: [],
        last: performance.now(),
        inputs: [],
      };
      h.map.on("zoomstart zoomend", (event) =>
        h.inputTrace.events.push({
          type: event.type,
          at: performance.now(),
          zoom: h.map.getZoom(),
        }),
      );
      const frame = () => {
        const now = performance.now();
        h.inputTrace.frames.push(now - h.inputTrace.last);
        h.inputTrace.last = now;
        if (now - h.inputTrace.start < 1400) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
      return h.map.getZoom();
    });
    const beforeRequests = requests;
    const box = await page
      .getByRole("button", { name: "Zoom in", exact: true })
      .boundingBox();
    let first;
    for (let input = 0; input < 6; input++) {
      if (input === 0)
        await page.evaluate(() => {
          const h = window.zoomHarness;
          h.firstZoomDone = new Promise((resolve) =>
            h.map.once("moveend", () => resolve(h.map.getZoom())),
          );
        });
      await page.evaluate((input) => {
        const h = window.zoomHarness,
          p = h.map.getContainer().querySelector(".leaflet-proxy");
        h.inputTrace.inputs.push({
          input,
          at: performance.now(),
          zoom: h.map.getZoom(),
          active: !!h.map.getContainer().querySelector(".leaflet-zoom-anim"),
          duration: p && getComputedStyle(p).transitionDuration,
        });
      }, input);
      if (wheel) {
        await page.mouse.move(400, 220);
        await page.mouse.wheel(0, -12);
      } else
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      // Controlled user input cadence, not a production delay or a retry.
      await page.waitForTimeout(120);
      if (input === 0)
        first = await page.evaluate(() => window.zoomHarness.firstZoomDone);
    }
    const expected = wheel
      ? initial + 6 * (first - initial)
      : initial + 6 * 0.25;
    const actual = await page.evaluate(() => {
      const h = window.zoomHarness;
      return {
        zoom: h.map.getZoom(),
        events: h.inputTrace.events.length,
        frames: h.inputTrace.frames.length,
        maxFrameGap: Math.max(...h.inputTrace.frames),
        elapsed: performance.now() - h.inputTrace.start,
      };
    });
    console.log("CONSECUTIVE ZOOM INPUTS", {
      kind: wheel ? "wheel" : "button",
      initial,
      expected,
      ...actual,
      requests: requests - beforeRequests,
    });
    if (Math.abs(actual.zoom - expected) > 0.0001)
      console.log(
        "ZOOM INPUT DETAIL",
        JSON.stringify(
          await page.evaluate(() => window.zoomHarness.inputTrace),
        ),
      );
    await expect
      .poll(() => page.evaluate(() => window.zoomHarness.map.getZoom()))
      .toBeCloseTo(expected, 4);
  });

for (const basemap of ["satellite", "basic"])
  test(`${basemap} keeps far-flight imagery continuous while official WMS requests only the destination level`, async ({ page }) => {
    let hold = false, release;
    const gate = new Promise((resolve) => (release = resolve));
    const pending = [];
    for (const pattern of ["**/services.arcgisonline.com/**", "**/tile.openstreetmap.org/**", "**/mapagent.fcgi?*"])
      await page.route(pattern, async (route) => {
        if (hold && pattern.includes("mapagent")) { pending.push(route); await gate; }
        await route.fulfill({ contentType: "image/png", body: image }).catch(() => {});
      });
    try {
      await harness(page);
      await page.evaluate((basemap) => {
        const h = window.zoomHarness;
        if (basemap !== "satellite") h.controller.setBaseMap(basemap);
        h.map.setView([24.67, 121.41], 10.5, { animate: false });
        h.controller.toggleExternalLayer("fault", true);
      }, basemap);
      await expect.poll(() => page.evaluate(() => {
        const images = [...document.querySelectorAll("#map .leaflet-tile")];
        return images.length > 0 && images.every((tile) => tile.complete && tile.naturalWidth > 0);
      })).toBe(true);
      await page.evaluate(() => {
        const h = window.zoomHarness;
        h.flight = { starts: [], frames: [], finished: false, marker: document.querySelector(".event-pin"), initialBounds: h.map.getBounds() };
        h.map.eachLayer((layer) => {
          if (typeof layer.getTileUrl === "function")
            layer.on("tileloadstart", (event) => h.flight.starts.push({
              zoom: event.coords.z, pane: layer.options.pane,
              viewZoom: h.map.getZoom(),
            }));
        });
        const sample = () => {
          const bounds = h.map.getContainer().getBoundingClientRect();
          const painted = [...document.querySelectorAll("#map .leaflet-tile-pane .leaflet-tile-loaded")].some((tile) => {
            const box = tile.getBoundingClientRect();
            return tile.complete && tile.naturalWidth > 0 && box.width > 0 && box.right > bounds.left && box.left < bounds.right && box.bottom > bounds.top && box.top < bounds.bottom;
          });
          h.flight.frames.push({ zoom: h.map.getZoom(), painted, known: h.flight.initialBounds.contains(h.map.getCenter()), marker: h.flight.marker.isConnected });
          if (!h.flight.finished) h.flight.frame = requestAnimationFrame(sample);
        };
        h.map.once("moveend", () => { h.flight.finished = true; });
        h.flight.frame = requestAnimationFrame(sample);
      });
      hold = true;
      await page.evaluate(() => window.zoomHarness.map.flyTo([24.17, 121.3], 15, { duration: 0.7 }));
      await expect.poll(() => page.evaluate(() => window.zoomHarness.flight.finished)).toBe(true);
      const evidence = await page.evaluate(() => {
        const f = window.zoomHarness.flight;
        return {
          starts: f.starts,
          cameraSamples: new Set(f.frames.map((frame) => frame.zoom.toFixed(3))).size,
          blankFrames: f.frames.filter((frame) => !frame.painted).length,
          knownBlankFrames: f.frames.filter((frame) => frame.known && !frame.painted).length,
          markerStable: f.frames.every((frame) => frame.marker),
        };
      });
      const baseStarts = evidence.starts.filter((item) => item.pane === "tilePane");
      const overlayStarts = evidence.starts.filter((item) => item.pane === "external-data");
      const baseLevels = [...new Set(baseStarts.map((item) => item.zoom))];
      console.log("MOTION RASTER", basemap, JSON.stringify({
        baseRequests: baseStarts.length, baseLevels,
        wmsRequests: overlayStarts.length, wmsLevels: [...new Set(overlayStarts.map((item) => item.zoom))],
        cameraSamples: evidence.cameraSamples, blankFrames: evidence.blankFrames,
        markerStable: evidence.markerStable,
      }));
      // Intermediate base coverage is necessary when the flight leaves the old
      // imagery footprint. Do not trade geographic continuity for request counts.
      expect(baseStarts.length).toBeGreaterThan(0);
      expect(baseLevels.length).toBeGreaterThan(1);
      expect(baseLevels).toContain(15);
      expect(baseStarts.some((item) => item.viewZoom !== 15)).toBe(true);
      expect(overlayStarts.length).toBeGreaterThan(0);
      expect([...new Set(overlayStarts.map((item) => item.zoom))]).toEqual([15]);
      expect(overlayStarts.every((item) => item.viewZoom === 15)).toBe(true);
      expect(evidence.cameraSamples).toBeGreaterThan(3);
      expect(evidence.blankFrames).toBe(0);
      expect(evidence.markerStable).toBe(true);
      // The expensive official overlay stays pending without clearing the base.
      // Releasing its source must then paint the actual destination overlay.
      release();
      await expect.poll(() => page.locator(".leaflet-external-data-pane .leaflet-tile-loaded").count()).toBeGreaterThan(0);
      await expect.poll(() => page.evaluate(visibleTiles)).toBeGreaterThan(0);
    } finally {
      release();
      await Promise.all(pending.map((route) => route.abort().catch(() => {})));
    }
  });

test("compact scale stays within 110 pixels and represents its actual ground distance", async ({ page }) => {
  await page.route("**/services.arcgisonline.com/**", (route) => route.fulfill({ contentType: "image/png", body: image }));
  await harness(page);
  for (const width of [950, 340]) {
    const detail = await page.evaluate((width) => {
      const map = window.zoomHarness.map;
      map.getContainer().style.width = `${width}px`;
      map.invalidateSize({ pan: false });
      const line = document.querySelector(".leaflet-control-scale-line"), y = map.getSize().y / 2;
      return {
        width: line.getBoundingClientRect().width,
        label: line.textContent,
        meters: map.distance(map.containerPointToLatLng([0, y]), map.containerPointToLatLng([line.getBoundingClientRect().width, y])),
      };
    }, width);
    expect(detail.width).toBeLessThanOrEqual(110);
    expect(detail.width).toBeGreaterThan(40);
    expect(detail.label).toMatch(/^\d+(?:\.\d+)? (m|km)$/);
    const labelMeters = parseFloat(detail.label) * (detail.label.endsWith(" km") ? 1000 : 1);
    expect(Math.abs(detail.meters - labelMeters) / labelMeters).toBeLessThan(0.05);
  }
});

test("raster panning keeps existing imagery during the gesture and requests the new view after release", async ({ page }) => {
  for (const pattern of ["**/services.arcgisonline.com/**", "**/mapagent.fcgi?*"])
    await page.route(pattern, (route) => route.fulfill({ contentType: "image/png", body: image }));
  await harness(page);
  await page.evaluate(() => window.zoomHarness.controller.toggleExternalLayer("fault", true));
  await expect.poll(() => page.evaluate(() => {
    const tiles = [...document.querySelectorAll("#map .leaflet-tile")];
    return tiles.length > 0 && tiles.every((tile) => tile.complete && tile.naturalWidth > 0);
  })).toBe(true);
  await page.evaluate(() => {
    const h = window.zoomHarness;
    h.pan = { starts: [], ended: false, tiles: [...document.querySelectorAll("#map .leaflet-tile-loaded")], marker: document.querySelector(".event-pin") };
    h.map.eachLayer((layer) => {
      if (typeof layer.getTileUrl === "function")
        layer.on("tileloadstart", () => h.pan.starts.push(layer.options.pane));
    });
    h.map.once("moveend", () => { h.pan.ended = true; });
  });
  await page.mouse.move(350, 220);
  await page.mouse.down();
  try {
    for (const x of [470, 590, 710]) {
      await page.mouse.move(x, 220, { steps: 8 });
      // A sustained user gesture across the native 200ms tile update interval.
      await page.waitForTimeout(120);
    }
    expect(await page.evaluate(() => window.zoomHarness.pan.starts)).toEqual([]);
    expect(await page.evaluate(() => window.zoomHarness.pan.tiles.some((tile) => tile.isConnected))).toBe(true);
    expect(await page.evaluate(() => window.zoomHarness.pan.marker.isConnected)).toBe(true);
  } finally {
    await page.mouse.up();
  }
  await expect.poll(() => page.evaluate(() => window.zoomHarness.pan.ended)).toBe(true);
  await expect.poll(() => page.evaluate(() => [...new Set(window.zoomHarness.pan.starts)].sort()))
    .toEqual(["external-data", "tilePane"]);
  await expect.poll(() => page.evaluate(visibleTiles)).toBeGreaterThan(0);
});

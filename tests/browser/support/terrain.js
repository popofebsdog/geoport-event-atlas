import { expect } from "@playwright/test";

// The component bounds source loading at 15 s, including its dynamic import.
// Allow mounting/DOM settlement around that deadline, rather than the default 5 s.
export const TERRAIN_STATE_TIMEOUT = 17000;
const observations = new WeakMap();
const sourceRequest = (url) =>
  /maplibre-gl-worker|elevation-tiles-prod|services\.arcgisonline\.com|tile\.openstreetmap\.org/.test(url);
const publicPath = (url) => {
  const parsed = new URL(url);
  return parsed.origin + parsed.pathname;
};

export function observeTerrain(page) {
  const evidence = { pageErrors: [], requests: 0, sources: [] };
  const remember = (entry) => {
    evidence.sources.push(entry);
    if (evidence.sources.length > 20) evidence.sources.shift();
  };
  const onError = (error) => {
    if (evidence.pageErrors.length < 10) evidence.pageErrors.push(error.message);
  };
  const onRequest = (request) => {
    if (!sourceRequest(request.url())) return;
    evidence.requests++;
    remember({ url: publicPath(request.url()), state: "requested" });
  };
  const onResponse = (response) => {
    if (sourceRequest(response.url()))
      remember({ url: publicPath(response.url()), status: response.status() });
  };
  const onFailed = (request) => {
    if (sourceRequest(request.url()))
      remember({ url: publicPath(request.url()), failure: request.failure()?.errorText });
  };
  page.on("pageerror", onError);
  page.on("request", onRequest);
  page.on("response", onResponse);
  page.on("requestfailed", onFailed);
  observations.set(page, {
    evidence,
    detach: () => {
      page.off("pageerror", onError);
      page.off("request", onRequest);
      page.off("response", onResponse);
      page.off("requestfailed", onFailed);
    },
  });
}

export async function waitForTerrain(page, expected = "ready", options = {}) {
  const terrain = page.locator("[data-terrain-state]");
  await expect(terrain, "terrain must finish within its bounded source-loading budget")
    .toHaveAttribute("data-terrain-state", /^(ready|unsupported|error|timeout)$/, {
      timeout: options.timeout ?? TERRAIN_STATE_TIMEOUT,
    });
  // An unexpected terminal state fails immediately, rather than waiting for a
  // ready-only selector to appear after the component has already failed.
  expect(await terrain.getAttribute("data-terrain-state"), "terrain terminal state").toBe(expected);
  await expect(terrain).toBeVisible();
}

// Wait for a newly painted frame, including source work, without treating a
// previous ready state or immediately serialized GeoJSON as a rendered result.
export async function waitForTerrainIdle(page, mapName = "appTerrain") {
  const result = await page.evaluate(
    ({ mapName, timeout }) => new Promise((resolve) => {
      const map = window[mapName], started = performance.now(), timeline = [];
      let lastRender = -Infinity;
      const snapshot = (type) => {
        try {
          const canvas = map.getCanvas(), center = map.getCenter();
          const sources = Object.fromEntries(Object.keys(map.getStyle()?.sources ?? {})
            .map((id) => [id, map.isSourceLoaded(id)]));
          return {
            type, elapsed: Math.round(performance.now() - started),
            moving: map.isMoving(), zooming: map.isZooming(), rotating: map.isRotating(),
            tilesLoaded: map.areTilesLoaded(), loaded: map.loaded(),
            styleLoaded: map.isStyleLoaded(), sources,
            zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch(),
            center: [center.lng, center.lat], connected: canvas.isConnected,
            canvas: { width: canvas.width, height: canvas.height,
              clientWidth: canvas.clientWidth, clientHeight: canvas.clientHeight },
          };
        } catch (error) {
          return { type, elapsed: Math.round(performance.now() - started),
            inspectionError: String(error) };
        }
      };
      const initial = snapshot("begin");
      const remember = (type) => {
        timeline.push(snapshot(type));
        if (timeline.length > 40) timeline.shift();
      };
      const onRender = () => {
        const now = performance.now();
        if (now - lastRender < 500) return;
        lastRender = now;
        remember("render");
      };
      const onResize = () => remember("resize");
      const onMoveEnd = () => remember("moveend");
      const finish = (ready, reason) => {
        clearTimeout(timer);
        map.off("idle", onIdle);
        map.off("render", onRender);
        map.off("resize", onResize);
        map.off("moveend", onMoveEnd);
        resolve({ painted: ready, reason, initial, final: snapshot(reason), timeline });
      };
      const onIdle = () => {
        remember("idle");
        finish(map.areTilesLoaded() && !map.isMoving(), "idle");
      };
      const timer = setTimeout(() => finish(false, "timeout"), timeout);
      map.once("idle", onIdle);
      map.on("render", onRender);
      map.on("resize", onResize);
      map.on("moveend", onMoveEnd);
      map.triggerRepaint();
    }),
    { mapName, timeout: TERRAIN_STATE_TIMEOUT },
  );
  if (!result.painted) console.log("Terrain paint diagnostics:", JSON.stringify(result, null, 2));
  expect(result.painted, "terrain must finish painting within its bounded setup budget").toBe(true);
}

// Observe public methods/events without changing camera actions or listening to
// DOM transitionend (which can interfere with vendor event delivery in Chromium).
export async function observeTerrainCompass(page) {
  await page.evaluate(() => {
    const map = window.appTerrain;
    const trace = [];
    window.terrainCompassTrace = trace;
    const remember = (type, detail) => {
      trace.push({
        type, detail, at: Math.round(performance.now()),
        bearing: map.getBearing(), moving: map.isMoving(),
        width: map.getCanvas().clientWidth, height: map.getCanvas().clientHeight,
      });
      if (trace.length > 40) trace.shift();
    };
    const originals = new Map();
    for (const method of ["resize", "jumpTo", "resetNorth"]) {
      const original = map[method];
      originals.set(method, original);
      map[method] = function (...args) {
        remember(method, JSON.stringify(args[0]));
        return original.apply(this, args);
      };
    }
    const events = new Map();
    for (const type of ["movestart", "moveend", "rotatestart", "rotateend"]) {
      const listener = () => remember(type);
      events.set(type, listener);
      map.on(type, listener);
    }
    const onClick = (event) => {
      if (event.target.closest?.(".maplibregl-ctrl-compass"))
        remember("click", { x: event.clientX, y: event.clientY, trusted: event.isTrusted });
    };
    document.addEventListener("click", onClick, true);
    window.terrainCompassTraceCleanup = () => {
      for (const [method, original] of originals) map[method] = original;
      for (const [type, listener] of events) map.off(type, listener);
      document.removeEventListener("click", onClick, true);
    };
  });
}

export async function finishTerrainObservation(page, testInfo) {
  const observation = observations.get(page);
  if (!observation) return;
  try {
    if (testInfo.status !== testInfo.expectedStatus) {
      const dom = await page.evaluate(() =>
        [...document.querySelectorAll("[data-terrain-state]")].map((node) => {
          const bounds = node.getBoundingClientRect();
          const canvas = node.querySelector("canvas");
          return {
            state: node.getAttribute("data-terrain-state"),
            status: node.querySelector(".terrain-status")?.textContent?.trim(),
            width: bounds.width,
            height: bounds.height,
            canvas: canvas ? { width: canvas.width, height: canvas.height } : null,
          };
        }),
      ).catch(() => "page unavailable");
      const compass = await page.evaluate(() => window.terrainCompassTrace).catch(() => undefined);
      const hit = await page.evaluate(() => window.terrainCompassHit).catch(() => undefined);
      const body = JSON.stringify({ terrain: dom, compass, hit, ...observation.evidence }, null, 2);
      // The job log remains useful even before CI's failure artifacts arrive.
      console.error("Terrain failure diagnostics:\n" + body);
      await testInfo.attach("terrain-diagnostics", { body, contentType: "application/json" });
    }
  } finally {
    await page.evaluate(() => window.terrainCompassTraceCleanup?.()).catch(() => {});
    observation.detach();
    observations.delete(page);
  }
}

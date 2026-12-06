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
      const body = JSON.stringify({ terrain: dom, ...observation.evidence }, null, 2);
      // The job log remains useful even before CI's failure artifacts arrive.
      console.error("Terrain failure diagnostics:\n" + body);
      await testInfo.attach("terrain-diagnostics", { body, contentType: "application/json" });
    }
  } finally {
    observation.detach();
    observations.delete(page);
  }
}

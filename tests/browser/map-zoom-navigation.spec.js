import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
const image = await readFile(
  new URL("../fixtures/terrain-dem-fixture.png", import.meta.url),
);
const projects = [
  { id: "zoom-a", name: "縮放舊專案", lat: 24.67, lng: 121.4 },
  { id: "zoom-b", name: "縮放新專案", lat: 22.6, lng: 120.3 },
  { id: "zoom-c", name: "最後專案", lat: 23.5, lng: 120.5 },
];
async function app(page) {
  const source = await (
      await page.request.get("/src/composables/useProjectMap.js")
    ).text(),
    leaf = source.match(/from ["']([^"']*\/leaflet\.js[^"']*)["']/)[1];
  await page.route("**/src/main.js*", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body:
        `import __L from '${leaf}';const __setView=__L.Map.prototype.setView;__L.Map.prototype.setView=function(...args){if(this.getContainer().id==='map')window.reviewMap=this;return __setView.apply(this,args)};\n` +
        (await response.text()),
    });
  });
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    let items = [];
    if (path === "/api/projects") items = projects;
    else if (path.endsWith("/events")) {
      const p = projects.find((item) => path.includes("/" + item.id + "/"));
      items = p
        ? [
            {
              id: p.id + "-event",
              project_id: p.id,
              title: p.name + "紀錄",
              record_kind: "event",
              occurred_at: "2026-12-04T00:00:00Z",
              date_precision: "datetime",
              photos: [],
              lat: p.lat,
              lng: p.lng,
            },
          ]
        : [];
    }
    return route.fulfill({
      json: { items, next: null },
      headers: { "Access-Control-Allow-Origin": "*" },
    });
  });
  await page.route("**/services.arcgisonline.com/**", (route) =>
    route.fulfill({ contentType: "image/png", body: image }),
  );
  await page.goto("/#/projects/zoom-a");
  await expect
    .poll(() => page.evaluate(() => window.reviewMap?.getZoom()))
    .toBe(15);
  // Exercise the normal router under Leaflet's whole-level transition duration,
  // including platforms where only its 250 ms fallback ends the transition.
  await page.addStyleTag({
    content:
      "#map .leaflet-zoom-anim .leaflet-zoom-animated{transition-duration:250ms!important}",
  });
}
test("a normal project hash navigation during zoom reaches the new project camera and marker", async ({
  page,
}) => {
  await app(page);
  await page.evaluate(() =>
    window.reviewMap.once(
      "zoomanim",
      () => (window.location.hash = "/projects/zoom-b"),
    ),
  );
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: projects[1].name, exact: true }),
  ).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.reviewMap.getCenter().lat))
    .toBeCloseTo(projects[1].lat, 3);
  await expect
    .poll(() => page.evaluate(() => window.reviewMap.getCenter().lng))
    .toBeCloseTo(projects[1].lng, 3);
  await expect(
    page.getByTitle("事件：縮放新專案紀錄", { exact: true }),
  ).toBeInViewport();
});
test("only the latest project camera intent survives and overview cancels an unfinished zoom intent", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await app(page);
  await page.evaluate(() =>
    window.reviewMap.once("zoomanim", () => {
      window.location.hash = "/projects/zoom-b";
    }),
  );
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: projects[1].name, exact: true }),
  ).toBeVisible();
  await page.evaluate(() => (window.location.hash = "/projects/zoom-c"));
  await expect(
    page.getByRole("heading", { name: projects[2].name, exact: true }),
  ).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.reviewMap.getCenter().lat))
    .toBeCloseTo(projects[2].lat, 3);
  await expect(
    page.getByTitle("事件：最後專案紀錄", { exact: true }),
  ).toBeInViewport();
  await page.evaluate(() =>
    window.reviewMap.once("zoomanim", () => (window.location.hash = "/")),
  );
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect(page.locator("#map")).toHaveCount(0);
  // Cover the original library fallback after the old map's UI has disappeared.
  await page.waitForTimeout(350);
  expect(errors).toEqual([]);
});

import { readRecord, selectRecordKind } from "./support/records";
import { test, expect } from "@playwright/test";
import { API_BASE, UI_ORIGIN } from "./support/api";
const headers = {
  Origin: UI_ORIGIN,
  Authorization: "Bearer local-development-only-not-for-production",
};
const red =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jC0sAAAAASUVORK5CYII=";
async function seed(request, count = 2) {
  const p = await request.post(API_BASE + "/api/projects", {
    headers,
    data: { name: "1203 故事與比較", lat: 24.67, lng: 121.4 },
  });
  expect(p.status()).toBe(201);
  const project = await p.json(),
    events = [];
  for (let i = 0; i < count; i++) {
    const response = await request.post(
      `${API_BASE}/api/projects/${project.id}/events`,
      {
        headers,
        data: {
          title: `圖資紀錄 ${i + 1}`,
          description: "可比對影像及具體地物。".repeat(5),
          occurred_at: `2026-12-${String(i + 1).padStart(2, "0")}T01:00:00Z`,
          lat: 24.67 + i * 0.001,
          lng: 121.4 + i * 0.001,
          photos: i < 2 ? [red] : [],
        },
      },
    );
    expect(response.status()).toBe(201);
    events.push(await response.json());
  }
  return { project, events };
}
async function setup(page, project) {
  await page.route("**/tile.openstreetmap.org/**", (r) => r.abort());
  await page.route("**/services.arcgisonline.com/**", (r) => r.abort());
  await page.goto(`/#/projects/${project.id}`);
}
test("project photos compare in a common canvas with a reveal slider and reversible alignment", async ({
  page,
  request,
}) => {
  const { project } = await seed(request);
  try {
    await setup(page, project);
    await readRecord(page, "圖資紀錄 1");
    const reader = page.getByRole("dialog", { name: "事件網頁閱讀區" });
    await reader.screenshot({ path: ".local/comparison-before.png" });
    await reader.getByRole("button", { name: "照片比較", exact: true }).click();
    const compare = reader.getByRole("region", {
      name: "影像滑桿比較",
      exact: true,
    });
    await expect(compare).toBeVisible();
    await expect(compare.getByLabel("左側影像", { exact: true })).toHaveValue(
      /.+/,
    );
    await expect(compare.getByLabel("右側影像", { exact: true })).toHaveValue(
      /.+/,
    );
    const before = compare.getByAltText("比較左圖", { exact: true }),
      after = compare.getByAltText("比較右圖", { exact: true });
    await expect(before).toBeVisible();
    await expect(after).toBeVisible();
    const initial = await after.boundingBox();
    expect(
      Math.abs(initial.width - (await before.boundingBox()).width),
    ).toBeLessThan(2);
    const divider = compare.getByRole("slider", {
      name: "影像比較分隔位置",
      exact: true,
    });
    await divider.focus();
    await divider.press("End");
    await expect(divider).toHaveValue("100");
    await divider.press("Home");
    await expect(divider).toHaveValue("0");
    await compare.getByText("手動對齊右圖", { exact: true }).click();
    await compare.getByLabel("右圖縮放", { exact: true }).fill("1.5");
    await compare.getByLabel("右圖水平位移（%）", { exact: true }).fill("10");
    await expect
      .poll(async () => (await after.boundingBox()).width)
      .toBeGreaterThan(initial.width * 1.4);
    await compare
      .getByRole("button", { name: "復原對齊", exact: true })
      .click();
    await expect(compare.getByLabel("右圖縮放", { exact: true })).toHaveValue(
      "1",
    );
    await expect(
      compare.getByLabel("右圖水平位移（%）", { exact: true }),
    ).toHaveValue("0");
    await expect(compare.getByText(/視覺比對/)).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(compare).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  } finally {
    await fetch(`${API_BASE}/api/projects/${project.id}`, {
      method: "DELETE",
      headers,
    });
  }
});
async function observeProjectCamera(page) {
  const source = await (
    await page.request.get("/src/composables/useProjectMap.js")
  ).text();
  const leaflet = source.match(/from ["']([^"']*\/leaflet\.js[^"']*)["']/)[1];
  await page.route("**/src/main.js*", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body:
        `import __L from '${leaflet}';const __setView=__L.Map.prototype.setView;__L.Map.prototype.setView=function(...args){if(this.getContainer().id==='map')window.storyMap=this;return __setView.apply(this,args)};\n` +
        (await response.text()),
    });
  });
}
const camera = (page) =>
  page.evaluate(() => ({
    center: window.storyMap.getCenter(),
    zoom: window.storyMap.getZoom(),
  }));
const painted = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );

for (const mobile of [false, true])
  test(`${mobile ? "mobile" : "desktop"} manual horizontal history browsing never selects, moves the map or writes public records`, async ({
    page,
    request,
  }) => {
    const { project, events } = await seed(request, 5);
    const writes = [];
    try {
      if (mobile) await page.setViewportSize({ width: 390, height: 844 });
      await observeProjectCamera(page);
      await setup(page, project);
      await expect(page.locator(".history-track .event-card")).toHaveCount(5);
      if (mobile)
        await page.getByRole("button", { name: "時間軸", exact: true }).click();
      await expect(
        page.getByRole("button", { name: "捲動導覽", exact: true }),
      ).toHaveCount(0);
      if (mobile)
        await page.getByRole("button", { name: "地圖", exact: true }).click();
      await painted(page);
      page.on("request", (req) => {
        if (
          req.url().startsWith(API_BASE + "/api/") &&
          !["GET", "HEAD", "OPTIONS"].includes(req.method())
        )
          writes.push(req.url());
      });
      const before = await camera(page);
      await page
        .locator(`[data-event-id="${events[3].id}"] .event-card`)
        .evaluate((node) =>
          node.scrollIntoView({
            inline: "center",
            block: "nearest",
            behavior: "instant",
          }),
        );
      await expect
        .poll(() =>
          page.locator(".history-track").evaluate((node) => node.scrollLeft),
        )
        .toBeGreaterThan(0);
      await painted(page);
      expect(await camera(page)).toEqual(before);
      await expect(page.locator(".event-card.chosen")).toHaveCount(0);
      await expect(page.locator(".event-pin.focused")).toHaveCount(0);
      await expect(
        page.getByRole("dialog", { name: "事件網頁閱讀區", exact: true }),
      ).toHaveCount(0);
      if (mobile) {
        await expect(
          page.getByRole("button", { name: "地圖", exact: true }),
        ).toHaveAttribute("aria-pressed", "true");
        await selectRecordKind(page, "現地調查");
        await selectRecordKind(page, "事件時間軸");
        await expect(page.locator(".event-card.chosen")).toHaveCount(0);
      } else {
        const reader = await readRecord(page, "圖資紀錄 4");
        await reader
          .getByRole("button", { name: "上一筆事件", exact: true })
          .click();
        await expect(
          reader.getByRole("heading", { name: "圖資紀錄 3", exact: true }),
        ).toBeVisible();
        await expect(reader.locator("header time")).toContainText("2026/12/03");
        await expect(
          page.locator(`[data-event-id="${events[2].id}"] .event-card`),
        ).toHaveClass(/chosen/);
      }
      const saved = await request
        .get(`${API_BASE}/api/projects/${project.id}/events`)
        .then((response) => response.json());
      expect(saved.items).toHaveLength(5);
      expect(saved.items.map((row) => row.id).sort()).toEqual(
        events.map((row) => row.id).sort(),
      );
      expect(writes).toEqual([]);
    } finally {
      await request.delete(`${API_BASE}/api/projects/${project.id}`, {
        headers,
      });
    }
  });

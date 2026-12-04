import { test, expect } from "@playwright/test";
import { API_BASE, UI_ORIGIN } from "./support/api";
const headers = {
  Origin: UI_ORIGIN,
  Authorization: "Bearer local-development-only-not-for-production",
};
async function seed(request) {
  const p = await request.post(API_BASE + "/api/projects", {
    headers,
    data: { name: "1203 閱讀回歸", lat: 24.67, lng: 121.4 },
  });
  expect(p.status()).toBe(201);
  const project = await p.json();
  const saved = await request.post(
    `${API_BASE}/api/projects/${project.id}/events`,
    {
      headers,
      data: {
        title: "保留地圖的事件",
        description: "閱讀時仍需看見實際位置",
        occurred_at: "2026-12-03T01:00:00Z",
        lat: 24.671,
        lng: 121.402,
        category: "disaster",
      },
    },
  );
  expect(saved.status()).toBe(201);
  return { project, event: await saved.json() };
}
async function offlineTiles(page) {
  await page.route("**/tile.openstreetmap.org/**", (r) => r.abort());
  await page.route("**/services.arcgisonline.com/**", (r) => r.abort());
}
test("four themed views separate investigation and analysis from the event chronology", async ({
  page,
  request,
}) => {
  const { project } = await seed(request);
  try {
    await offlineTiles(page);
    await page.goto(`/#/projects/${project.id}`);
    for (const name of ["事件時間軸", "現地調查", "模擬與分析", "研判成果"])
      await expect(page.getByRole("tab", { name, exact: true })).toBeVisible();
    await page.getByRole("tab", { name: "現地調查", exact: true }).click();
    await expect(page.locator(".event-card")).toHaveCount(0);
    await page.getByRole("tab", { name: "事件時間軸", exact: true }).click();
    await expect(
      page.getByRole("button", { name: /保留地圖的事件.*查看紀錄/ }),
    ).toBeVisible();
  } finally {
    await request.delete(`${API_BASE}/api/projects/${project.id}`, { headers });
  }
});
test("reading keeps an interactive half-width map and restores the list, including mobile", async ({
  page,
  request,
}) => {
  const { project } = await seed(request);
  try {
    await offlineTiles(page);
    await page.goto(`/#/projects/${project.id}`);
    await page
      .getByRole("button", { name: /保留地圖的事件.*查看紀錄/ })
      .click();
    const reader = page.getByRole("dialog", { name: "事件網頁閱讀區" }),
      map = page.locator("#map");
    await expect(reader).toBeVisible();
    const rb = await reader.boundingBox(),
      mb = await map.boundingBox();
    expect(Math.abs(rb.width - mb.width)).toBeLessThan(80);
    expect(mb.x + mb.width).toBeLessThanOrEqual(rb.x + 2);
    await page.getByRole("button", { name: "Zoom in", exact: true }).click();
    await page.getByRole("button", { name: "展開閱讀區", exact: true }).click();
    await expect(reader).toHaveClass(/reader-wide/);
    await page.getByRole("button", { name: "縮回閱讀區", exact: true }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(map).toBeVisible();
    await expect(reader).toBeVisible();
    const mobileMap = await map.boundingBox(),
      mobileReader = await reader.boundingBox();
    expect(mobileMap.y + mobileMap.height).toBeLessThanOrEqual(
      mobileReader.y + 2,
    );
    expect(mobileMap.height).toBeGreaterThanOrEqual(160);
    await page
      .getByRole("button", { name: "關閉事件網頁", exact: true })
      .click();
    await page.getByRole("button", { name: "時間軸", exact: true }).click();
    await expect(
      page.getByRole("button", { name: /保留地圖的事件.*查看紀錄/ }),
    ).toBeVisible();
  } finally {
    await request.delete(`${API_BASE}/api/projects/${project.id}`, { headers });
  }
});

import {
  readRecord,
  historyCard,
  selectRecordKind,
  enterEditMode,
} from "./support/records";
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
test("flat record filters keep investigations separate from the event chronology", async ({
  page,
  request,
}) => {
  const { project } = await seed(request);
  try {
    await offlineTiles(page);
    await page.goto(`/#/projects/${project.id}`);
    const main = page.getByRole("tablist", { name: "資料分類", exact: true });
    for (const name of [
      "全部",
      "事件時間軸",
      "現地調查",
      "模擬與分析",
      "研判成果",
    ])
      await expect(main.getByRole("tab", { name, exact: true })).toBeVisible();
    await expect(main.getByRole("tab")).toHaveCount(5);
    await selectRecordKind(page, "現地調查");
    await expect(page.locator(".event-card")).toHaveCount(0);
    await selectRecordKind(page, "事件時間軸");
    await expect(historyCard(page, "保留地圖的事件")).toBeVisible();
  } finally {
    await request.delete(`${API_BASE}/api/projects/${project.id}`, { headers });
  }
});
test("reading keeps an interactive half-width map and restores the rail and management access, including mobile", async ({
  page,
  request,
}) => {
  const { project } = await seed(request);
  try {
    await offlineTiles(page);
    await page.goto(`/#/projects/${project.id}`);
    await readRecord(page, "保留地圖的事件");
    const reader = page.getByRole("dialog", { name: "事件網頁閱讀區" }),
      map = page.locator("#map");
    await expect(reader).toBeVisible();
    const rb = await reader.boundingBox(),
      mb = await map.boundingBox();
    expect(Math.abs(rb.width - mb.width)).toBeLessThan(80);
    expect(mb.x + mb.width).toBeLessThanOrEqual(rb.x + 2);
    await page.setViewportSize({ width: 900, height: 900 });
    const tabletMap = await map.boundingBox(),
      tabletReader = await reader.boundingBox();
    expect(Math.abs(tabletMap.width - tabletReader.width)).toBeLessThan(4);
    await page.getByRole("button", { name: "展開閱讀區", exact: true }).click();
    await expect(map).not.toBeVisible();
    await page.getByRole("button", { name: "縮回閱讀區", exact: true }).click();
    await page.setViewportSize({ width: 1280, height: 900 });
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
    expect(mobileReader.y + mobileReader.height).toBeLessThanOrEqual(845);
    expect(mobileReader.height).toBeGreaterThanOrEqual(280);
    await page
      .getByRole("button", { name: "關閉事件網頁", exact: true })
      .click();
    await expect(historyCard(page, "保留地圖的事件")).toBeVisible();
    await page.getByRole("button", { name: "時間軸", exact: true }).click();
    await expect(page.locator(".timeline-management > summary")).toHaveCount(0);
    await enterEditMode(page);
    await expect(page.locator(".timeline-management > summary")).toBeVisible();
  } finally {
    await request.delete(`${API_BASE}/api/projects/${project.id}`, { headers });
  }
});

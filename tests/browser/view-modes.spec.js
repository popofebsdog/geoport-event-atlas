import { showHistoryEntries } from "./support/records";
import { test, expect } from "@playwright/test";
async function setup(page) {
  const records = ["event", "event", "survey", "simulation", "research"].map(
    (kind, index) => ({
      id: `mode-${index}`,
      project_id: "modes",
      title: `${kind}資料${index}`,
      record_kind: kind,
      occurred_at: `2026-12-0${index + 1}T01:00:00Z`,
      date_precision: "datetime",
      category: "other",
      description: "真實操作流程測試",
      lat: 24.67 + index * 0.025,
      lng: 121.4 + index * 0.025,
      photos: [],
    }),
  );
  await page.route("https://**/*", (route) => route.abort());
  await page.route("**/api/**", (route) =>
    route.fulfill({
      json: {
        items:
          new URL(route.request().url()).pathname === "/api/projects"
            ? [{ id: "modes", name: "鳥瞰與調查導覽", lat: 24.67, lng: 121.4 }]
            : route.request().url().includes("/events")
              ? records
              : [],
        next: null,
      },
    }),
  );
  await page.goto("/#/projects/modes");
}
const tabs = (page) =>
  page.getByRole("tablist", { name: "資料分類", exact: true });
const reader = (page) =>
  page.getByRole("dialog", { name: "事件網頁閱讀區", exact: true });

test("Map range replaces the redundant overview button and keeps the selected classification read-only", async ({
  page,
}) => {
  await setup(page);
  await tabs(page).getByRole("tab", { name: "全部", exact: true }).click();
  await expect(page.locator(".timeline .event-card")).toHaveCount(5);
  await expect(
    page.getByRole("button", { name: "鳥瞰事件", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "專案範圍", exact: true }).click();
  await expect(
    tabs(page).getByRole("tab", { name: "全部", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".timeline .event-card")).toHaveCount(5);
  await tabs(page)
    .getByRole("tab", { name: "事件時間軸", exact: true })
    .click();
  await expect(page.locator(".timeline .event-card")).toHaveCount(2);
  await expect(
    page.locator('#map .event-pin:not([data-record-kind="event"])'),
  ).toHaveCount(0);
  await expect(reader(page)).toHaveCount(0);
});

test("Investigation tour reads the selected and remembered category separately from event history", async ({
  page,
}) => {
  await setup(page);
  await tabs(page).getByRole("tab", { name: "研判成果", exact: true }).click();
  await showHistoryEntries(page);
  await page.getByRole("button", { name: "調查歷程", exact: true }).click();
  await expect(
    reader(page).getByRole("heading", { name: "research資料4", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "關閉事件網頁", exact: true }).click();
  await expect(reader(page)).toHaveCount(0);
  await tabs(page)
    .getByRole("tab", { name: "事件時間軸", exact: true })
    .click();
  await showHistoryEntries(page);
  await page.getByRole("button", { name: "調查歷程", exact: true }).click();
  await expect(
    reader(page).getByRole("heading", { name: "research資料4", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "關閉事件網頁", exact: true }).click();
  await tabs(page)
    .getByRole("tab", { name: "模擬與分析", exact: true })
    .click();
  await showHistoryEntries(page);
  await page.getByRole("button", { name: "調查歷程", exact: true }).click();
  await expect(
    reader(page).getByRole("heading", { name: "simulation資料3", exact: true }),
  ).toBeVisible();
});

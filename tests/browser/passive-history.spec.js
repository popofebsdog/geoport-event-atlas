import { showHistoryEntries } from "./support/records";
import { test, expect } from "@playwright/test";

async function setup(page) {
  await page.route("https://**/*", (route) => route.abort());
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({
      json: {
        items:
          path === "/api/projects"
            ? [{ id: "history", name: "時間履歷驗收", lat: 24.67, lng: 121.4 }]
            : path.endsWith("/events")
              ? [1, 2].map((i) => ({
                  id: `r${i}`,
                  project_id: "history",
                  title: `履歷紀錄${i}`,
                  description: "保留資訊供閱讀",
                  record_kind: "event",
                  category: "other",
                  occurred_at: `2026-12-0${i}T01:00:00Z`,
                  lat: 24.67 + i * 0.02,
                  lng: 121.4 + i * 0.02,
                  photos: [],
                }))
              : [],
        next: null,
      },
    });
  });
  await page.goto("/#/projects/history");
}
const reader = (page) =>
  page.getByRole("dialog", { name: "事件網頁閱讀區", exact: true });

test("history cards are passive information and do not move focus or open details", async ({
  page,
}) => {
  await setup(page);
  const card = page.locator('.timeline [data-event-id="r1"] .event-card');
  await card.click();
  await expect(reader(page)).toHaveCount(0);
  await expect(page.locator(".event-card.chosen")).toHaveCount(0);
  expect(await card.evaluate((el) => el.tagName)).toBe("ARTICLE");
  await expect(page.getByRole("button", { name: /定位事件：/ })).toHaveCount(0);
  await expect(card).not.toContainText("查看紀錄");
});

test("Start opens details, resumes the current record and Reader controls navigate without a second read button", async ({
  page,
}) => {
  await setup(page);
  await showHistoryEntries(page);
  await page.getByRole("button", { name: "事件歷程", exact: true }).click();
  await expect(
    reader(page).getByRole("heading", { name: "履歷紀錄1", exact: true }),
  ).toBeVisible();
  await reader(page)
    .getByRole("button", { name: "下一筆事件", exact: true })
    .click();
  await expect(
    reader(page).getByRole("heading", { name: "履歷紀錄2", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "關閉事件網頁", exact: true }).click();
  await showHistoryEntries(page);
  await page.getByRole("button", { name: "事件歷程", exact: true }).click();
  await expect(
    reader(page).getByRole("heading", { name: "履歷紀錄2", exact: true }),
  ).toBeVisible();
  await reader(page)
    .getByRole("button", { name: "上一筆事件", exact: true })
    .click();
  await expect(
    reader(page).getByRole("heading", { name: "履歷紀錄1", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "閱讀目前事件", exact: true }),
  ).toHaveCount(0);
  await expect(
    reader(page).getByRole("button", { name: "鳥瞰事件", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "關閉事件網頁", exact: true }).click();
  await page.getByRole("button", { name: "專案範圍", exact: true }).click();
  await expect(reader(page)).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "事件歷程", exact: true }),
  ).toBeVisible();
});

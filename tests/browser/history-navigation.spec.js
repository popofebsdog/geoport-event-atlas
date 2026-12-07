import { showHistoryEntries } from "./support/records";
import { test, expect } from "@playwright/test";

async function setup(page, emptyKind = "") {
  const records = ["event", "event", "survey", "simulation", "research"]
    .map((kind, index) => ({
      id: `history-${index}`,
      project_id: "history-nav",
      title: `${kind}紀錄${index}`,
      record_kind: kind,
      category: "other",
      date_precision: "date",
      occurred_at: `2026-12-0${index + 1}`,
      lat: 24.67 + index * 0.01,
      lng: 121.4 + index * 0.01,
      photos: [],
      description: "歷程閱讀內容",
    }))
    .filter((record) => record.record_kind !== emptyKind);
  await page.route("https://**/*", (route) => route.abort());
  await page.route("**/api/**", (route) =>
    route.fulfill({
      json: {
        items:
          new URL(route.request().url()).pathname === "/api/projects"
            ? [
                {
                  id: "history-nav",
                  name: "歷程階層驗收",
                  lat: 24.67,
                  lng: 121.4,
                },
              ]
            : route.request().url().includes("/events")
              ? records
              : [],
        next: null,
      },
    }),
  );
  await page.goto("/#/projects/history-nav");
}
const main = (page) =>
  page.getByRole("tablist", { name: "資料分類", exact: true });
const reader = (page) =>
  page.getByRole("dialog", { name: "事件網頁閱讀區", exact: true });

test("browse navigation preserves All and the four flat record filters", async ({
  page,
}) => {
  await setup(page);
  await expect(main(page).getByRole("tab")).toHaveText([
    "全部5",
    "事件時間軸2",
    "現地調查1",
    "模擬與分析1",
    "研判成果1",
  ]);
  await main(page)
    .getByRole("tab", { name: "事件時間軸", exact: true })
    .focus();
  await page.keyboard.press("End");
  await expect(
    main(page).getByRole("tab", { name: "研判成果", exact: true }),
  ).toBeFocused();
  await expect(
    page.getByRole("article", { name: "research紀錄4", exact: true }),
  ).toBeVisible();
});

test("event reading requires exiting the session before another history can be chosen", async ({
  page,
}) => {
  await setup(page);
  await showHistoryEntries(page);
  await page.getByRole("button", { name: "事件歷程", exact: true }).click();
  await expect(reader(page)).toBeVisible();
  await expect(main(page).getByRole("tab")).toHaveText(["事件時間軸2"]);
  await expect(
    page.getByRole("tab", { name: "現地調查", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "返回導覽", exact: true }).click();
  await expect(reader(page)).toHaveCount(0);
  await expect(
    main(page).getByRole("tab", { name: "事件時間軸", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(
    main(page).getByRole("tab", { name: "事件時間軸", exact: true }),
  ).toBeFocused();
});

test("investigation reading switches only its child category and closing preserves that category", async ({
  page,
}) => {
  await setup(page);
  await main(page).getByRole("tab", { name: "研判成果", exact: true }).click();
  await showHistoryEntries(page);
  await page.getByRole("button", { name: "調查歷程", exact: true }).click();
  await expect(
    reader(page).getByRole("heading", { name: "research紀錄4", exact: true }),
  ).toBeVisible();
  await expect(main(page).getByRole("tab")).toHaveText([
    "現地調查1",
    "模擬與分析1",
    "研判成果1",
  ]);
  await main(page).getByRole("tab", { name: "研判成果", exact: true }).focus();
  await page.keyboard.press("Home");
  await expect(
    main(page).getByRole("tab", { name: "現地調查", exact: true }),
  ).toBeFocused();
  await expect(
    reader(page).getByRole("heading", { name: "survey紀錄2", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("tab", { name: "事件時間軸", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "關閉事件網頁", exact: true }).click();
  await expect(main(page).getByRole("tab")).toHaveCount(5);
  await expect(
    main(page).getByRole("tab", { name: "現地調查", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
});

test("an empty investigation filter remains in its session until explicitly exited", async ({
  page,
}) => {
  await setup(page, "simulation");
  await main(page).getByRole("tab", { name: "研判成果", exact: true }).click();
  await showHistoryEntries(page);
  await page.getByRole("button", { name: "調查歷程", exact: true }).click();
  await expect(reader(page)).toBeVisible();
  await main(page)
    .getByRole("tab", { name: "模擬與分析", exact: true })
    .click();
  await expect(reader(page)).toHaveCount(0);
  await expect(main(page).getByRole("tab")).toHaveCount(3);
  await expect(
    page.getByRole("tab", { name: "事件時間軸", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "返回導覽", exact: true }).click();
  await expect(
    main(page).getByRole("tab", { name: "模擬與分析", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
});

test("390px investigation browse and single-row reading stay within the viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  await main(page).getByRole("tab", { name: "現地調查", exact: true }).click();

  const workspace = await page.locator(".project-workspace").boundingBox();
  expect(workspace.y + workspace.height).toBeLessThanOrEqual(844);
  await showHistoryEntries(page);
  await page.getByRole("button", { name: "調查歷程", exact: true }).click();
  await expect(reader(page)).toBeVisible();
  const bounds = await reader(page).boundingBox();
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(844);
  const nav = await page.locator(".history-session-nav").boundingBox();
  expect(nav.height).toBeLessThanOrEqual(44);
  await expect(
    page.getByRole("button", { name: "返回導覽", exact: true }),
  ).toBeInViewport();
  for (const control of [
    page.getByLabel("指北針", { exact: true }),
    page.getByRole("button", { name: "Zoom in", exact: true }),
  ]) {
    await expect
      .poll(() =>
        control.evaluate((node) => {
          const box = node.getBoundingClientRect();
          return node.contains(
            document.elementFromPoint(
              box.x + box.width / 2,
              box.y + box.height / 2,
            ),
          );
        }),
      )
      .toBe(true);
  }
});

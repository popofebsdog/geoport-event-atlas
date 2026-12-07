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

for (const exit of ["返回導覽", "關閉事件網頁"])
  test(`history entries survive investigation ${exit} without resetting filters or project`, async ({
    page,
  }) => {
    await setup(page);
    await main(page)
      .getByRole("tab", { name: "現地調查", exact: true })
      .click();
    await page.locator(".timeline-filters > summary").click();
    await page.getByLabel("起日", { exact: true }).fill("2026-12-01");
    await page.getByLabel("迄日", { exact: true }).fill("2026-12-05");
    await showHistoryEntries(page);
    await page.getByRole("button", { name: "調查歷程", exact: true }).click();
    await expect(reader(page)).toHaveAttribute("aria-busy", "false");
    await expect(reader(page).locator("header h2")).toHaveText("survey紀錄2");
    await page.getByRole("button", { name: exit, exact: true }).click();
    await expect(reader(page)).toHaveCount(0);
    await expect(page).toHaveURL(/#\/projects\/history-nav$/);
    await expect(
      main(page).getByRole("tab", { name: "現地調查", exact: true }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(page.getByLabel("起日", { exact: true })).toHaveValue(
      "2026-12-01",
    );
    await expect(page.getByLabel("迄日", { exact: true })).toHaveValue(
      "2026-12-05",
    );
    const mapBox = await page.locator("#map").boundingBox();
    const pin = await page
      .locator('.leaflet-marker-icon[title="事件：survey紀錄2"]')
      .boundingBox();
    expect(
      Math.hypot(
        pin.x + pin.width / 2 - mapBox.x - mapBox.width / 2,
        pin.y + pin.height / 2 - mapBox.y - mapBox.height / 2,
      ),
    ).toBeLessThanOrEqual(1);
    for (const name of ["事件歷程", "調查歷程"])
      await expect(
        page.getByRole("button", { name, exact: true }),
      ).toBeEnabled();
    await page.getByRole("button", { name: "事件歷程", exact: true }).click();
    await expect(reader(page)).toHaveAttribute("aria-busy", "false");
    await expect(reader(page).locator("header h2")).toHaveText("event紀錄0");
    await expect(main(page).getByRole("tab")).toHaveText(["事件時間軸2"]);
    await expect(
      page.getByRole("button", { name: "調查歷程", exact: true }),
    ).toHaveCount(0);
  });

test("history entries remain available after exiting an empty research category", async ({
  page,
}) => {
  await setup(page, "research");
  await showHistoryEntries(page);
  await page.getByRole("button", { name: "調查歷程", exact: true }).click();
  await expect(reader(page)).toHaveAttribute("aria-busy", "false");
  await main(page).getByRole("tab", { name: "研判成果", exact: true }).click();
  await expect(reader(page)).toHaveCount(0);
  await expect(main(page).getByRole("tab")).toHaveCount(3);
  await page.getByRole("button", { name: "返回導覽", exact: true }).click();
  await expect(
    main(page).getByRole("tab", { name: "研判成果", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  for (const name of ["事件歷程", "調查歷程"])
    await expect(page.getByRole("button", { name, exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "事件歷程", exact: true }).click();
  await expect(reader(page)).toHaveAttribute("aria-busy", "false");
  await expect(reader(page).locator("header h2")).toHaveText("event紀錄0");
});

test("history entries stay visible and disabled when dates exclude both histories", async ({
  page,
}) => {
  await setup(page);
  await main(page).getByRole("tab", { name: "研判成果", exact: true }).click();
  await page.locator(".timeline-filters > summary").click();
  await page.getByLabel("起日", { exact: true }).fill("2027-01-01");
  for (const name of ["事件歷程", "調查歷程"]) {
    const entry = page.getByRole("button", { name, exact: true });
    await expect(entry).toBeVisible();
    await expect(entry).toBeDisabled();
  }
  await expect(page.getByLabel("起日", { exact: true })).toHaveValue(
    "2027-01-01",
  );
  await expect(reader(page)).toHaveCount(0);
});

import { recordStep } from "./support/forms";
import {
  readRecord,
  selectRecordKind,
  enterEditMode,
  goGuide,
} from "./support/records";
import { test, expect } from "@playwright/test";

const records = [
  {
    id: "a",
    title: "歷史事件",
    record_kind: "event",
    category: "disaster",
    occurred_at: "2026-12-01T01:00:00Z",
    date_precision: "datetime",
  },
  {
    id: "b",
    title: "現場調查",
    record_kind: "survey",
    category: "survey",
    occurred_at: "2026-12-02",
    date_precision: "date",
  },
  {
    id: "c",
    title: "未定日期模擬",
    record_kind: "simulation",
    category: "other",
    occurred_at: null,
    date_precision: "none",
  },
  {
    id: "d",
    title: "研判報告",
    record_kind: "research",
    category: "other",
    occurred_at: "2026-12-03",
    date_precision: "date",
  },
  {
    id: "e",
    title: "既有現調",
    category: "survey",
    occurred_at: "2026-12-04",
    date_precision: "date",
  },
].map((record, index) => ({
  ...record,
  project_id: "all-project",
  lat: 24.67 + index * 0.03,
  lng: 121.4 + index * 0.03,
  description: "",
  photos: [],
}));

async function setup(page) {
  const writes = [],
    saved = [];
  await page.route("https://**/*", (route) => route.abort());
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (route.request().method() === "POST" && path.endsWith("/events")) {
      const input = route.request().postDataJSON();
      writes.push(input);
      if (
        !["event", "survey", "simulation", "research"].includes(
          input.record_kind,
        )
      )
        return route.fulfill({
          status: 400,
          json: { error: "不可儲存全部檢視為資料分類" },
        });
      const record = { ...input, id: "new-record", project_id: "all-project" };
      saved.push(record);
      return route.fulfill({ status: 201, json: record });
    }
    return route.fulfill({
      json: {
        items:
          path === "/api/projects"
            ? [
                {
                  id: "all-project",
                  name: "全部分類驗收",
                  lat: 24.67,
                  lng: 121.4,
                },
              ]
            : path.endsWith("/events")
              ? [...records, ...saved]
              : [],
        next: null,
      },
    });
  });
  await page.goto("/#/projects/all-project");
  return writes;
}
const kinds = (page) =>
  page.getByRole("tablist", { name: "資料分類", exact: true });

test("All is left of the four kinds and keeps list, map, filters and reader in sync", async ({
  page,
}) => {
  await setup(page);
  await expect(kinds(page).getByRole("tab")).toHaveText([
    "全部5",
    "事件時間軸1",
    "現地調查2",
    "模擬與分析1",
    "研判成果1",
  ]);
  await selectRecordKind(page, "全部");
  await expect(page.locator(".timeline .event-card")).toHaveCount(5);
  await expect(page.locator("#map .event-pin")).toHaveCount(5);
  for (const kind of ["event", "survey", "simulation", "research"])
    await expect(
      page.locator(`#map .event-pin[data-record-kind="${kind}"]`),
    ).toHaveCount(kind === "survey" ? 2 : 1);
  await expect(
    page.locator(".event-card.record-kind-simulation time"),
  ).toHaveText("無日期");
  await page.getByText("篩選紀錄", { exact: true }).click();
  await page.getByLabel("起日", { exact: true }).fill("2026-12-03");
  await expect(page.locator(".timeline .event-card")).toHaveCount(2);
  await expect(page.locator("#map .event-pin")).toHaveCount(2);
  await page.getByLabel("起日", { exact: true }).fill("2026-12-04");
  await expect(page.locator(".timeline .event-card")).toHaveCount(1);
  await readRecord(page, "既有現調");
  await expect(
    page
      .getByRole("dialog", { name: "事件網頁閱讀區", exact: true })
      .getByRole("heading", { name: "既有現調", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "關閉事件網頁", exact: true }).click();
  await selectRecordKind(page, "模擬與分析");
  await expect(page.locator(".timeline .event-card")).toHaveCount(1);
  await selectRecordKind(page, "全部");
  await expect(page.locator(".timeline .event-card")).toHaveCount(5);
  await expect(
    page.getByRole("region", { name: "篩選摘要", exact: true }),
  ).toContainText("5 / 5 筆");
});

test("creating from All saves a real kind and retains the combined view", async ({
  page,
}) => {
  const writes = await setup(page);
  await selectRecordKind(page, "全部");
  await enterEditMode(page);
  await page.getByRole("button", { name: "＋ 新增紀錄", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("主類型", { exact: true }).selectOption("research");
  await dialog.getByLabel("標題", { exact: true }).fill("新增研判資料");
  await recordStep(dialog,3);
  await dialog
    .getByLabel("管理員金鑰", { exact: true })
    .fill("test-fixture-key");
  await dialog.getByRole("button", { name: "儲存並公開", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await goGuide(page);
  expect(writes).toHaveLength(1);
  expect(writes[0].record_kind).toBe("research");
  await expect(
    kinds(page).getByRole("tab", { name: "全部", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".timeline .event-card")).toHaveCount(6);
  await selectRecordKind(page, "研判成果");
  await expect(
    page
      .getByRole("tablist", { name: "資料分類", exact: true })
      .getByRole("tab", { name: "研判成果", exact: true }),
  ).toContainText("2");
  await selectRecordKind(page, "全部");
  await expect(
    kinds(page).getByRole("tab", { name: "全部", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
});

test("All is a view only; adding a record offers a valid kind and mobile keeps All reachable", async ({
  page,
}) => {
  await setup(page);
  await selectRecordKind(page, "全部");
  await enterEditMode(page);
  await page.getByRole("button", { name: "＋ 新增紀錄", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const kind = dialog.getByLabel("主類型", { exact: true });
  await expect(kind).toHaveValue("event");
  await expect(kind.locator("option")).toHaveCount(4);
  await page.getByRole("button", { name: "取消", exact: true }).click();
  await goGuide(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    kinds(page).getByRole("tab", { name: "全部", exact: true }),
  ).toBeInViewport();
  await expect(
    kinds(page).getByRole("tab", { name: "全部", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

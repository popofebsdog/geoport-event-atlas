import { recordStep } from "./support/forms";
import {
  readRecord,
  historyCard,
  selectRecordKind,
  showRecordManagement,
  enterEditMode,
  goGuide,
} from "./support/records";
import { test, expect } from "@playwright/test";
import { API_BASE, UI_ORIGIN } from "./support/api";
const headers = {
  Origin: UI_ORIGIN,
  Authorization: "Bearer local-development-only-not-for-production",
};
test("date-only and undated investigation records save HTTP links and original animated GIF without entering the event chronology", async ({
  page,
  request,
}) => {
  const p = await request.post(API_BASE + "/api/projects", {
    headers,
    data: { name: "1203 時間與媒體", lat: 24.67, lng: 121.4 },
  });
  expect(p.status()).toBe(201);
  const project = await p.json();
  try {
    await page.route("**/tile.openstreetmap.org/**", (r) => r.abort());
    await page.route("**/services.arcgisonline.com/**", (r) => r.abort());
    await page.goto(`/#/projects/${project.id}`);
    await enterEditMode(page);
    await page
      .getByRole("button", { name: "＋ 新增事件", exact: true })
      .click();
    const form = page.locator("dialog[open]");
    await form.getByLabel("主類型", { exact: true }).selectOption("survey");
    await form.getByLabel("標題", { exact: true }).fill("只有日期的現調");
    await recordStep(form,2);
    await form.getByLabel("日期（選填）", { exact: true }).fill("2026-12-03");
    await expect(
      form.getByLabel("時間（選填，臺灣 UTC+8）", { exact: true }),
    ).toHaveValue("");
    await recordStep(form,3);
    await form
      .getByLabel("介紹網頁／圖片／雲端檔案網址（選填）")
      .fill("http://140.113.21.54/GeoSlop/trafficlight.html");
    await form.getByLabel("匯入類型", {exact:true}).selectOption("photos");
    await form
      .getByLabel("上傳 GIF 動畫", { exact: true })
      .setInputFiles("tests/fixtures/two-frame.gif");
    await form
      .getByLabel("管理員金鑰", { exact: true })
      .fill("local-development-only-not-for-production");
    await form.getByRole("button", { name: "儲存並公開", exact: true }).click();
    await expect(form).not.toBeVisible();
    await goGuide(page);
    await selectRecordKind(page, "現地調查");
    const card = historyCard(page, "只有日期的現調");
    await expect(card).toContainText("2026/12/03");
    await expect(card.locator("time")).not.toContainText(":");
    await readRecord(page, "只有日期的現調");
    const reader = page.getByRole("dialog", { name: "事件網頁閱讀區" });
    await expect(
      reader.getByRole("link", { name: "開啟原網站", exact: true }),
    ).toHaveAttribute("href", "http://140.113.21.54/GeoSlop/trafficlight.html");
    await expect(reader.locator("iframe")).toHaveCount(0);
    await reader
      .getByRole("button", { name: "GIF動畫（1）", exact: true })
      .click();
    await expect(
      reader.getByAltText("只有日期的現調・GIF動畫 1"),
    ).toBeVisible();
    await reader
      .getByRole("button", { name: "關閉事件網頁", exact: true })
      .click();
    await showRecordManagement(page);
    await page
      .getByRole("button", { name: "紀錄操作：只有日期的現調", exact: true })
      .click();
    await page
      .getByRole("button", { name: "編輯事件：只有日期的現調", exact: true })
      .click();
    await recordStep(form,2);
    await expect(form.getByLabel("日期（選填）", { exact: true })).toHaveValue(
      "2026-12-03",
    );
    await expect(
      form.getByLabel("時間（選填，臺灣 UTC+8）", { exact: true }),
    ).toHaveValue("");
    await form.getByLabel("日期（選填）", { exact: true }).fill("");
    await recordStep(form,3);
    await form.getByRole("button", { name: "儲存修改", exact: true }).click();
    await goGuide(page);
    await expect(card).toContainText("無日期");
    await page.reload();
    await selectRecordKind(page, "現地調查");
    await expect(card).toContainText("無日期");
    const data = await request
      .get(`${API_BASE}/api/projects/${project.id}/events`)
      .then((r) => r.json());
    expect(data.items).toHaveLength(1);
    expect(data.items[0]).toMatchObject({
      date_precision: "none",
      occurred_at: null,
      record_kind: "survey",
    });
    const original = await import("node:fs/promises").then((fs) =>
      fs.readFile("tests/fixtures/two-frame.gif"),
    );
    const gif = await request.get(
      `${API_BASE}/api/photos/${data.items[0].photos[0]}`,
    );
    expect(gif.headers()["content-type"]).toBe("image/gif");
    expect(await gif.body()).toEqual(original);
  } finally {
    await fetch(`${API_BASE}/api/projects/${project.id}`, {
      method: "DELETE",
      headers,
    });
  }
});

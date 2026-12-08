import {
  readRecord,
  historyCard,
  showRecordManagement,
  enterEditMode,
  goGuide,
} from "./support/records";
import { fillRecordDate, recordStep } from "./support/forms";
import { API_BASE, UI_ORIGIN } from "./support/api";
import { test, expect } from "@playwright/test";
const headers = {
  Origin: UI_ORIGIN,
  Authorization: "Bearer local-development-only-not-for-production",
};
test("upload photo without URL, view it, edit and remove it on desktop and mobile", async ({
  page,
  request,
}) => {
  const created = await request.post(`${API_BASE}/api/projects`, {
    headers,
    data: { name: "照片介面測試", lat: 24, lng: 121 },
  });
  expect(created.status()).toBe(201);
  const project = await created.json();
  try {
    await page.route("**/tile.openstreetmap.org/**", (r) => r.abort());
    await page.route("**/services.arcgisonline.com/**", (r) => r.abort());
    await page.goto("/");
    await page.locator(`[data-project-id="${project.id}"]`).click();
    await enterEditMode(page);
    await page
      .getByRole("button", { name: "＋ 新增事件", exact: true })
      .click();
    await page.getByLabel("標題", { exact: true }).fill("梅花颱風強降雨");
    await page
      .getByLabel("主敘述", { exact: true })
      .fill("直接放照片，無網址");
    await fillRecordDate(page, "2026-09-13T14:07");
    await recordStep(page.locator("dialog[open]"),3);
    const image = await page.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 40;
      c.height = 30;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "green";
      ctx.fillRect(0, 0, 40, 30);
      return c.toDataURL("image/png").split(",")[1];
    });
    await page.getByLabel("匯入類型", {exact:true}).selectOption("photos");
    await page.getByLabel("上傳照片（最多 5 張）").setInputFiles({
      name: "slope.png",
      mimeType: "image/png",
      buffer: Buffer.from(image, "base64"),
    });
    await expect(page.getByAltText("附件 1 預覽")).toBeVisible();
    await page
      .locator("dialog[open]")
      .getByLabel("管理員金鑰", { exact: true })
      .fill("local-development-only-not-for-production");
    await page.getByRole("button", { name: "儲存並公開", exact: true }).click();
    await goGuide(page);
    await expect(
      page.getByRole("heading", { name: "梅花颱風強降雨" }),
    ).toBeVisible();
    await expect(historyCard(page, "梅花颱風強降雨")).toContainText("1 張照片");
    await readRecord(page, "梅花颱風強降雨");
    const photo = page.getByAltText("梅花颱風強降雨・照片 1");
    await expect(photo).toBeVisible();
    await expect.poll(() => photo.evaluate((img) => img.naturalWidth)).toBe(40);
    await expect(page.locator("iframe")).toHaveCount(0);
    await page.screenshot({ path: "test-results/photos-desktop.png" });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(photo).toBeVisible();
    await page.screenshot({ path: "test-results/photos-mobile.png" });
    await page.getByRole("button", { name: "關閉事件網頁" }).click();
    await showRecordManagement(page);
    await page
      .getByRole("button", { name: "紀錄操作：梅花颱風強降雨", exact: true })
      .click();
    await page
      .getByRole("button", { name: "編輯事件：梅花颱風強降雨" })
      .click();
    await recordStep(page.locator("dialog[open]"),3);
    await expect(page.getByAltText("附件 1 預覽")).toBeVisible();
    await page.getByRole("button", { name: "移除附件 1" }).click();
    await page.getByRole("button", { name: "儲存修改", exact: true }).click();
    await goGuide(page);
    await expect(historyCard(page, "梅花颱風強降雨")).not.toContainText(
      "1 張照片",
    );
  } finally {
    await fetch(`${API_BASE}/api/projects/${project.id}`, {
      method: "DELETE",
      headers,
    });
  }
});

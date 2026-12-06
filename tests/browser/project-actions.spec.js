import { test, expect } from "@playwright/test";
import { API_BASE, UI_ORIGIN } from "./support/api";

const headers = {
  Origin: UI_ORIGIN,
  Authorization: "Bearer local-development-only-not-for-production",
};
test("project management buttons are direct and keyboard access retains existing administrator dialogs", async ({
  page,
  request,
}) => {
  const response = await request.post(`${API_BASE}/api/projects`, {
    headers,
    data: { name: "專案操作檢核", lat: 24.67, lng: 121.4 },
  });
  expect(response.status()).toBe(201);
  const project = await response.json();
  try {
    await page.route("**/tile.openstreetmap.org/**", (r) => r.abort());
    await page.route("**/services.arcgisonline.com/**", (r) => r.abort());
    await page.goto(`/#/projects/${project.id}`);
    const exportAction = page.getByRole("button", {
      name: "匯出專案",
      exact: true,
    });
    await expect(
      page.getByRole("button", { name: "專案操作", exact: true }),
    ).toHaveCount(0);
    for (const name of ["匯出專案", "編輯地區", "刪除地區"])
      await expect(
        page.getByRole("button", { name, exact: true }),
      ).toBeVisible();
    await exportAction.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "匯出紀錄", exact: true });
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByLabel("管理員金鑰", { exact: true }),
    ).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "驗證並匯出", exact: true }),
    ).toBeDisabled();
    await dialog.getByRole("button", { name: "取消", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "匯出專案", exact: true }),
    ).toBeFocused();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "時間軸", exact: true }).click();
    for (const name of ["匯出專案", "編輯地區", "刪除地區"]) {
      const action = page.getByRole("button", { name, exact: true });
      await expect(action).toBeVisible();
      expect((await action.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
  } finally {
    await fetch(`${API_BASE}/api/projects/${project.id}`, {
      method: "DELETE",
      headers,
    });
  }
});

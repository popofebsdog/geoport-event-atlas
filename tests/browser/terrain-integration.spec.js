import { test, expect } from "@playwright/test";
import { API_BASE, UI_ORIGIN } from "./support/api";
const headers = {
  Origin: UI_ORIGIN,
  Authorization: "Bearer local-development-only-not-for-production",
};
test("the real application enters the 3D view and can recover to 2D when WebGL is unavailable", async ({
  page,
  request,
}) => {
  const response = await request.post(API_BASE + "/api/projects", {
    headers,
    data: { name: "1203 3D入口", lat: 24.67, lng: 121.4 },
  });
  expect(response.status()).toBe(201);
  const project = await response.json();
  try {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type === "webgl" || type === "webgl2"
          ? null
          : original.call(this, type, ...args);
      };
    });
    await page.route("**/tile.openstreetmap.org/**", (r) => r.abort());
    await page.route("**/services.arcgisonline.com/**", (r) => r.abort());
    await page.goto(`/#/projects/${project.id}`);
    await page.getByRole("button", { name: "地圖底圖", exact: true }).click();
    await page.getByRole("radio", { name: "3D地形", exact: true }).check();
    await expect(
      page.getByRole("region", { name: "3D 地形", exact: true }),
    ).toBeVisible();
    await expect(page.getByText(/不支援 3D 地形所需的 WebGL/)).toBeVisible();
    await page
      .getByRole("button", { name: "返回 2D 地圖", exact: true })
      .click();
    await expect(
      page.getByRole("region", { name: "3D 地形", exact: true }),
    ).toHaveCount(0);
    await expect(page.locator("#map")).toBeVisible();
    await page.getByRole("button", { name: "建立標註", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "標點", exact: true }),
    ).toBeVisible();
  } finally {
    await fetch(`${API_BASE}/api/projects/${project.id}`, {
      method: "DELETE",
      headers,
    });
  }
});

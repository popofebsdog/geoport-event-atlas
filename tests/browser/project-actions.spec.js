import { test, expect } from "@playwright/test";
import { API_BASE, UI_ORIGIN } from "./support/api";
import { enterEditMode, selectRecordKind } from "./support/records";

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
    for (const name of ["匯出專案", "編輯地區", "刪除地區"])
      await expect(page.getByRole("button", { name, exact: true })).toHaveCount(
        0,
      );
    await enterEditMode(page);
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

test("renaming the current project retains edit mode and the active record/date context", async ({
  page,
  request,
}) => {
  const created = await request.post(`${API_BASE}/api/projects`, {
    headers,
    data: { name: "保留編輯目的", lat: 24.67, lng: 121.4 },
  });
  expect(created.status()).toBe(201);
  const project = await created.json();
  try {
    const event = await request.post(
      `${API_BASE}/api/projects/${project.id}/events`,
      {
        headers,
        data: {
          title: "既有現調內容",
          description: "仍在同一專案",
          record_kind: "survey",
          date_precision: "date",
          occurred_at: "2026-12-02",
        },
      },
    );
    expect(event.status()).toBe(201);
    await page.route("**/tile.openstreetmap.org/**", (route) => route.abort());
    await page.route("**/services.arcgisonline.com/**", (route) =>
      route.abort(),
    );
    await page.goto(`/#/projects/${project.id}`);
    await selectRecordKind(page, "現地調查");
    await page.locator(".timeline-filters > summary").click();
    await page.getByLabel("起日", { exact: true }).fill("2026-12-01");
    await enterEditMode(page);
    await page.getByRole("button", { name: "編輯地區", exact: true }).click();
    const form = page.locator("dialog[open]");
    await form.getByLabel("地區名稱", { exact: true }).fill("已更新的專案名稱");
    await form
      .getByLabel("管理員金鑰", { exact: true })
      .fill("local-development-only-not-for-production");
    await form.getByRole("button", { name: "儲存修改", exact: true }).click();
    await expect(form).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "已更新的專案名稱", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "新增模式", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.getByRole("tab", { name: "現地調查", exact: true }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(page.getByLabel("起日", { exact: true })).toHaveValue(
      "2026-12-01",
    );
    expect(
      (
        await request
          .get(`${API_BASE}/api/projects`)
          .then((response) => response.json())
      ).items.find((item) => item.id === project.id).name,
    ).toBe("已更新的專案名稱");
  } finally {
    await request.delete(`${API_BASE}/api/projects/${project.id}`, { headers });
  }
});

test("editing current project coordinates repaints inherited record positions without resetting the camera", async ({
  page,
  request,
}) => {
  const response = await request.post(`${API_BASE}/api/projects`, {
    headers,
    data: { name: "沿用地點座標更新", lat: 24.67, lng: 121.4 },
  });
  expect(response.status()).toBe(201);
  const project = await response.json();
  try {
    const event = await request.post(
      `${API_BASE}/api/projects/${project.id}/events`,
      {
        headers,
        data: {
          title: "隨地點移動的紀錄",
          description: "沿用所屬地點",
          occurred_at: "2026-12-01T01:00:00Z",
          lat: null,
          lng: null,
        },
      },
    );
    expect(event.status()).toBe(201);
    const source = await (
      await page.request.get("/src/composables/useProjectMap.js")
    ).text();
    const leaflet = source.match(/from ["']([^"']*\/leaflet\.js[^"']*)["']/)[1];
    await page.route("**/src/main.js*", async (route) => {
      const original = await route.fetch();
      await route.fulfill({
        response: original,
        body:
          `import __L from '${leaflet}';const __setView=__L.Map.prototype.setView;__L.Map.prototype.setView=function(...args){if(this.getContainer().id==='map')window.projectEditMap=this;return __setView.apply(this,args)};\n` +
          (await original.text()),
      });
    });
    await page.route("**/tile.openstreetmap.org/**", (route) => route.abort());
    await page.route("**/services.arcgisonline.com/**", (route) =>
      route.abort(),
    );
    await page.goto(`/#/projects/${project.id}`);
    const marker = page.getByTitle("事件：隨地點移動的紀錄", { exact: true });
    await expect(marker).toBeVisible();
    await enterEditMode(page);
    const camera = () =>
      page.evaluate(() => ({
        center: window.projectEditMap.getCenter(),
        zoom: window.projectEditMap.getZoom(),
      }));
    const before = await camera();
    await page.getByRole("button", { name: "編輯地區", exact: true }).click();
    const form = page.locator("dialog[open]");
    await form.getByLabel("緯度 Latitude", { exact: true }).fill("24.671");
    await form.getByLabel("經度 Longitude", { exact: true }).fill("121.401");
    await form
      .getByLabel("管理員金鑰", { exact: true })
      .fill("local-development-only-not-for-production");
    await form.getByRole("button", { name: "儲存修改", exact: true }).click();
    await expect(form).toHaveCount(0);
    const saved = (
      await request
        .get(`${API_BASE}/api/projects`)
        .then((result) => result.json())
    ).items.find((item) => item.id === project.id);
    expect(saved).toMatchObject({ lat: 24.671, lng: 121.401 });
    expect(await camera()).toEqual(before);
    await expect
      .poll(() =>
        marker.evaluate((node) => {
          const point = window.projectEditMap.latLngToContainerPoint([
            24.671, 121.401,
          ]);
          const box = node.getBoundingClientRect(),
            map = document.querySelector("#map").getBoundingClientRect();
          return Math.hypot(
            box.x + box.width / 2 - map.x - point.x,
            box.y + box.height / 2 - map.y - point.y,
          );
        }),
      )
      .toBeLessThanOrEqual(1);
    await expect(
      page.getByRole("button", { name: "新增模式", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
  } finally {
    await request.delete(`${API_BASE}/api/projects/${project.id}`, { headers });
  }
});

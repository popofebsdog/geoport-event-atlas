import { test, expect } from "@playwright/test";
import { API_BASE, UI_ORIGIN } from "./support/api";
import { readRecord } from "./support/records";

const headers = {
  Origin: UI_ORIGIN,
  Authorization: "Bearer local-development-only-not-for-production",
};
const embedTest = test.extend({
  embedProject: async ({ request }, use) => {
    const response = await request.post(`${API_BASE}/api/projects`, {
      headers,
      data: { name: "外部網頁載入邊界", lat: 24.67, lng: 121.4 },
    });
    expect(response.status()).toBe(201);
    const project = await response.json();
    await use(project);
    await request.delete(`${API_BASE}/api/projects/${project.id}`, { headers });
  },
});
embedTest.use({ reducedMotion: "reduce" });

async function record(request, project, title, url, occurred_at) {
  const response = await request.post(
    `${API_BASE}/api/projects/${project.id}/events`,
    { headers, data: { title, description: "受控外部頁面", url, occurred_at } },
  );
  expect(response.status()).toBe(201);
  return response.json();
}

async function holdSources(page) {
  const routes = [];
  await page.route("**/tile.openstreetmap.org/**", (route) => route.abort());
  await page.route("**/services.arcgisonline.com/**", (route) => route.abort());
  await page.route("**/api/events/*/media", (route) =>
    route.fulfill({ json: { kind: "web", verified: true } }),
  );
  for (const pattern of [
    "https://embed-slow.example/**",
    "https://drive.google.com/**",
  ])
    await page.route(pattern, (route) => {
      routes.push(route);
    });
  return routes;
}

async function timedPreview(page, project, title) {
  await page.goto(`/#/projects/${project.id}`);
  const reader = await readRecord(page, title);
  await expect(reader).toHaveAttribute("aria-busy", "false");
  await reader.getByRole("button", { name: "照片（0）", exact: true }).click();
  await expect(reader.locator("iframe")).toHaveCount(0);
  // The real camera has arrived. Only now control time, then mount a new iframe.
  const clockStart = new Date("2026-12-07T00:00:00Z");
  await page.clock.install({ time: clockStart });
  await page.clock.pauseAt(new Date(clockStart.getTime() + 1000));
  await reader.getByRole("button", { name: "網頁", exact: true }).click();
  await expect(reader.locator("iframe")).toHaveCount(1);
  return reader;
}

async function syncSameRecord(page, request, project, saved, description) {
  const updated = await request.put(`${API_BASE}/api/events/${saved.id}`, {
    headers,
    data: { ...saved, description },
  });
  expect(updated.status()).toBe(200);
  const refreshed = page.waitForResponse(
    (response) =>
      response.url().includes(`/api/projects/${project.id}/events`) &&
      response.request().method() === "GET",
  );
  await page.getByRole("button", { name: "重新同步", exact: true }).click();
  await refreshed;
  await page
    .getByRole("button", { name: `閱讀紀錄：${saved.title}`, exact: true })
    .click();
  const reader = page.getByRole("dialog", {
    name: "事件網頁閱讀區",
    exact: true,
  });
  await expect(reader).toHaveAttribute("aria-busy", "false");
  await expect(reader.locator(".reader-description")).toHaveText(description);
  return reader;
}

for (const kind of ["web", "drive"])
  embedTest(
    `${kind}: twelve seconds produces a neutral notice; retry resets time and a real late load clears it`,
    async ({ page, request, embedProject: project }) => {
      const source =
        kind === "web"
          ? "https://embed-slow.example/a"
          : "https://drive.google.com/file/d/controlled-file/view";
      await record(
        request,
        project,
        `慢速 ${kind}`,
        source,
        "2026-12-01T00:00:00Z",
      );
      const routes = await holdSources(page);
      const reader = await timedPreview(page, project, `慢速 ${kind}`);
      const iframe = await reader.locator("iframe").elementHandle();
      await page.clock.runFor(11999);
      await expect(
        reader.getByText("來源回應較慢", { exact: true }),
      ).toHaveCount(0);
      await page.clock.runFor(1);
      const notice = reader
        .getByRole("status")
        .filter({ hasText: "來源回應較慢" });
      await expect(notice).toBeVisible();
      for (const control of [
        notice.getByRole("button", { name: "重新載入預覽", exact: true }),
        notice.getByRole("link", { name: "開啟原網站", exact: true }),
      ])
        expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
      expect(
        (await reader.locator("iframe").boundingBox()).height,
      ).toBeGreaterThanOrEqual(200);
      await expect(
        reader.getByText("正在載入事件網頁…", { exact: true }),
      ).toHaveCount(0);
      expect(await iframe.evaluate((node) => node.isConnected)).toBe(true);
      await expect(
        notice.getByRole("link", { name: "開啟原網站", exact: true }),
      ).toHaveAttribute(
        "href",
        kind === "web"
          ? source
          : "https://drive.google.com/file/d/controlled-file/preview",
      );
      await notice
        .getByRole("button", { name: "重新載入預覽", exact: true })
        .click();
      await expect(notice).toHaveCount(0);
      await expect(
        reader.getByText("正在載入事件網頁…", { exact: true }),
      ).toBeVisible();
      expect(await iframe.evaluate((node) => node.isConnected)).toBe(false);
      await page.clock.runFor(11999);
      await expect(notice).toHaveCount(0);
      await page.clock.runFor(1);
      await expect(notice).toBeVisible();
      await expect.poll(() => routes.length).toBe(3);
      await routes.at(-1).fulfill({
        contentType: "text/html; charset=utf-8",
        body: "<h1>真正晚到的受控頁面</h1>",
      });
      await expect(
        reader
          .frameLocator("iframe")
          .getByRole("heading", { name: "真正晚到的受控頁面" }),
      ).toBeVisible();
      await expect(notice).toHaveCount(0);
      await expect(
        reader.getByText("正在載入事件網頁…", { exact: true }),
      ).toHaveCount(0);
    },
  );

embedTest(
  "old timers and a detached iframe load cannot change the next record; close disposes pending work",
  async ({ page, request, embedProject: project }) => {
    await record(
      request,
      project,
      "先前的慢速頁",
      "https://embed-slow.example/a",
      "2026-12-01T00:00:00Z",
    );
    await record(
      request,
      project,
      "下一個慢速頁",
      "https://embed-slow.example/b",
      "2026-12-02T00:00:00Z",
    );
    await holdSources(page);
    const reader = await timedPreview(page, project, "先前的慢速頁");
    const oldIframe = await reader.locator("iframe").elementHandle();
    await page.clock.runFor(11000);
    await reader
      .getByRole("button", { name: "下一筆事件", exact: true })
      .click();
    await expect(reader.locator("header h2")).toHaveText("下一個慢速頁");
    await expect(reader).toHaveAttribute("aria-busy", "false");
    await expect(reader.locator("iframe")).toHaveAttribute(
      "src",
      "https://embed-slow.example/b",
    );
    // Model an already queued load delivered by the old, detached DOM node.
    await oldIframe.evaluate((node) => node.dispatchEvent(new Event("load")));
    await page.clock.runFor(1000);
    await expect(reader.getByText("來源回應較慢", { exact: true })).toHaveCount(
      0,
    );
    await expect(
      reader.getByText("正在載入事件網頁…", { exact: true }),
    ).toBeVisible();
    await page.clock.runFor(11000);
    await expect(
      reader.getByRole("status").filter({ hasText: "來源回應較慢" }),
    ).toBeVisible();
    await reader
      .getByRole("button", { name: "關閉事件網頁", exact: true })
      .click();
    await page.clock.runFor(13000);
    await expect(reader).toHaveCount(0);
    await expect(page.getByText("來源回應較慢", { exact: true })).toHaveCount(
      0,
    );
    const reopened = await readRecord(page, "先前的慢速頁");
    await expect(
      reopened.getByText("來源回應較慢", { exact: true }),
    ).toHaveCount(0);
    await expect(
      reopened.getByText("正在載入事件網頁…", { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "所有地區專案", exact: true })
      .click();
    await page.clock.runFor(13000);
    await expect(
      page.getByRole("heading", { name: "地區專案", exact: true }),
    ).toBeVisible();
    await expect(reader).toHaveCount(0);
    await expect(page.getByText("來源回應較慢", { exact: true })).toHaveCount(
      0,
    );
  },
);

for (const kind of ["web", "reloaded-drive"])
  embedTest(
    `synchronizing the same loaded ${kind} retains its iframe and completed load state`,
    async ({ page, request, embedProject: project }) => {
      const source =
        kind === "web"
          ? "https://embed-slow.example/loaded"
          : "https://drive.google.com/file/d/controlled-loaded/view";
      const saved = await record(
        request,
        project,
        `已載入 ${kind}`,
        source,
        "2026-12-01T00:00:00Z",
      );
      await holdSources(page);
      let loads = 0;
      await page.route(
        kind === "web" ? source : "https://drive.google.com/**",
        (route) => {
          loads++;
          return route.fulfill({
            contentType: "text/html; charset=utf-8",
            body: "<h1>已完成的網頁</h1>",
          });
        },
      );
      await page.goto(`/#/projects/${project.id}`);
      const reader = await readRecord(page, saved.title);
      const content = reader
        .frameLocator("iframe")
        .getByRole("heading", { name: "已完成的網頁" });
      await expect(content).toBeVisible();
      await expect(
        reader.getByText("正在載入事件網頁…", { exact: true }),
      ).toHaveCount(0);
      if (kind === "reloaded-drive") {
        await reader
          .getByRole("button", { name: "重新載入預覽", exact: true })
          .click();
        await expect.poll(() => loads).toBe(2);
        await expect(content).toBeVisible();
        await expect(
          reader.getByText("正在載入事件網頁…", { exact: true }),
        ).toHaveCount(0);
      }
      const frame = await reader.locator("iframe").elementHandle();
      const previousLoads = loads;
      await syncSameRecord(page, request, project, saved, "真實同步後的內容");
      expect(await frame.evaluate((node) => node.isConnected)).toBe(true);
      await expect(content).toBeVisible();
      await page.clock.install();
      await page.clock.runFor(12001);
      await expect(
        reader.getByText("正在載入事件網頁…", { exact: true }),
      ).toHaveCount(0);
      await expect(
        reader.getByText("來源回應較慢", { exact: true }),
      ).toHaveCount(0);
      expect(loads).toBe(previousLoads);
    },
  );

embedTest(
  "synchronizing the same pending or slow iframe preserves its original deadline and status",
  async ({ page, request, embedProject: project }) => {
    const saved = await record(
      request,
      project,
      "同步中的慢速來源",
      "https://embed-slow.example/sync",
      "2026-12-01T00:00:00Z",
    );
    await holdSources(page);
    const reader = await timedPreview(page, project, saved.title);
    const frame = await reader.locator("iframe").elementHandle();
    await page.clock.runFor(6000);
    await syncSameRecord(page, request, project, saved, "同步未完成的來源");
    expect(await frame.evaluate((node) => node.isConnected)).toBe(true);
    await expect(
      reader.getByText("正在載入事件網頁…", { exact: true }),
    ).toBeVisible();
    await page.clock.runFor(5999);
    await expect(reader.getByText("來源回應較慢", { exact: true })).toHaveCount(
      0,
    );
    await page.clock.runFor(1);
    await expect(
      reader.getByText("來源回應較慢", { exact: true }),
    ).toBeVisible();
    await syncSameRecord(page, request, project, saved, "同步已逾時的來源");
    expect(await frame.evaluate((node) => node.isConnected)).toBe(true);
    await expect(
      reader.getByText("來源回應較慢", { exact: true }),
    ).toBeVisible();
    await expect(
      reader.getByText("正在載入事件網頁…", { exact: true }),
    ).toHaveCount(0);
  },
);

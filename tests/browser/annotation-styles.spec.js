import { saveAnnotations as save } from "./support/annotations";
import { readRecord } from "./support/records";
import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { API_BASE, UI_ORIGIN } from "./support/api";
import { openAnnotations } from "./support/maps";
import { readKml, writeKml } from "../../shared/kml.js";

const key = "local-development-only-not-for-production";
const headers = { Origin: UI_ORIGIN, Authorization: `Bearer ${key}` };
const definitions = [
  ["舊觀測點", { type: "Point", coordinates: [121.005, 24.204] }],
  [
    "舊巡查線",
    {
      type: "LineString",
      coordinates: [
        [121.001, 24.202],
        [121.01, 24.208],
      ],
    },
  ],
  [
    "舊調查面",
    {
      type: "Polygon",
      coordinates: [
        [
          [121, 24.2],
          [121.01, 24.2],
          [121.01, 24.21],
          [121, 24.2],
        ],
      ],
    },
  ],
];
async function fixture(request, page) {
  page.on("pageerror", (error) => console.error(error.message));
  const projectResponse = await request.post(`${API_BASE}/api/projects`, {
    headers,
    data: { name: "標註樣式與關聯驗收", lat: 24.204, lng: 121.005 },
  });
  expect(projectResponse.status()).toBe(201);
  const project = await projectResponse.json();
  const eventResponse = await request.post(
    `${API_BASE}/api/projects/${project.id}/events`,
    {
      headers,
      data: {
        title: "關聯觀測紀錄",
        description: "觀測紀錄",
        occurred_at: "2026-12-03T01:00:00Z",
      },
    },
  );
  expect(eventResponse.status()).toBe(201);
  const event = await eventResponse.json();
  const created = await request.post(
    `${API_BASE}/api/projects/${project.id}/features`,
    {
      headers,
      data: {
        geojson: {
          type: "FeatureCollection",
          features: definitions.map(([name, geometry]) => ({
            type: "Feature",
            properties: { name },
            geometry,
          })),
        },
      },
    },
  );
  expect(created.status()).toBe(201);
  const { items } = await created.json();
  await page.route("**/tile.openstreetmap.org/**", (route) => route.abort());
  await page.route("**/services.arcgisonline.com/**", (route) => route.abort());
  await page.goto(`/#/projects/${project.id}`);
  await openAnnotations(page);
  return { project, event, items };
}
async function editor(page, name) {
  const edit = page.getByRole("button", {
    name: `編輯標註：${name}`,
    exact: true,
  });
  await expect(edit).toBeVisible({ timeout: 3000 });
  await edit.click();
  const dialog = page.getByRole("dialog", {
    name: "編輯地圖標註",
    exact: true,
  });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("管理員金鑰", { exact: true }).fill(key);
  return dialog;
}
async function stored(request, project) {
  return (
    await request
      .get(`${API_BASE}/api/projects/${project.id}/features`)
      .then((r) => r.json())
  ).items;
}

async function reloadAnnotations(page, project) {
  const reads = ["events", "features"].map((resource) =>
    page
      .waitForResponse(
        (response) =>
          response.request().method() === "GET" &&
          new URL(response.url()).pathname ===
            `/api/projects/${project.id}/${resource}`,
      )
      .then(async (response) => {
        const diagnostic = `重新載入 ${resource} HTTP ${response.status()}`;
        expect(response.ok(), diagnostic).toBe(true);
        const body = await response.json();
        expect(Array.isArray(body.items), diagnostic).toBe(true);
        for (const item of body.items)
          expect(item.project_id, diagnostic).toBe(project.id);
        return body.items;
      }),
  );
  const [events, features] = await Promise.all([...reads, page.reload()]);
  await openAnnotations(page);
  return { events, features };
}

test("a valid slow PUT remains pending until its feature response arrives", async ({
  page,
  request,
}) => {
  const { project, items } = await fixture(request, page);
  let pending;
  try {
    await page.route(`**/api/features/${items[0].id}`, (route) => {
      pending = (async () => {
        const started = performance.now();
        const response = await route.fetch();
        expect(response.status()).toBe(200);
        const backendMs = performance.now() - started;
        // Six seconds in total, not six more after a potentially slow backend.
        const holdMs = Math.max(0, Math.ceil(6000 - backendMs));
        if (holdMs) await new Promise((resolve) => setTimeout(resolve, holdMs));
        const responseMs = performance.now() - started;
        expect(responseMs).toBeGreaterThanOrEqual(6000);
        console.log("SLOW ANNOTATION PUT", { backendMs, holdMs, responseMs });
        await route.fulfill({ response });
      })();
      return pending;
    });
    const dialog = await editor(page, "舊觀測點");
    await dialog
      .getByLabel("標註名稱", { exact: true })
      .fill("慢回應仍正確保存");
    await save(dialog);
    const point = (await stored(request, project)).find(
      (feature) => feature.id === items[0].id,
    );
    expect(point).toMatchObject({
      name: "慢回應仍正確保存",
      geometry: definitions[0][1],
    });
  } finally {
    await pending?.catch(() => {});
    await request.delete(`${API_BASE}/api/projects/${project.id}`, { headers });
  }
});

test("a feature response after the API deadline keeps the draft and timeout instead of reporting success", async ({
  page,
  request,
}) => {
  const { project, items } = await fixture(request, page);
  let pending, resolveBackend, release, backend;
  const backendReady = new Promise((resolve) => (resolveBackend = resolve));
  const held = new Promise((resolve) => (release = resolve));
  try {
    await page.route(`**/api/features/${items[0].id}`, (route) => {
      pending = (async () => {
        try {
          const response = await route.fetch();
          expect(response.status()).toBe(200);
          backend = await response.json();
          resolveBackend();
          await held;
          await route.fulfill({ response });
        } finally {
          resolveBackend();
        }
      })();
      return pending;
    });
    const dialog = await editor(page, "舊觀測點");
    await dialog.getByLabel("標註名稱", { exact: true }).fill("晚回應保留草稿");
    const clockStart = new Date("2026-12-07T00:00:00Z");
    await page.clock.install({ time: clockStart });
    await page.clock.pauseAt(new Date(clockStart.getTime() + 1000));
    const submit = dialog.getByRole("button", {
      name: "儲存標註",
      exact: true,
    });
    await submit.click();
    await backendReady;
    expect(backend).toMatchObject({
      id: items[0].id,
      name: "晚回應保留草稿",
      geometry: definitions[0][1],
    });
    await page.clock.runFor(14999);
    await expect(
      dialog.getByRole("button", { name: "儲存中…", exact: true }),
    ).toBeDisabled();
    await expect(dialog.getByRole("alert")).toHaveCount(0);
    await page.clock.runFor(1);
    await expect(dialog.getByRole("alert")).toHaveText("連線逾時");
    await expect(submit).toBeEnabled();
    release();
    await pending;
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("alert")).toHaveText("連線逾時");
    await expect(dialog.getByLabel("標註名稱", { exact: true })).toHaveValue(
      "晚回應保留草稿",
    );
    expect(
      (await stored(request, project)).find(
        (feature) => feature.id === items[0].id,
      ),
    ).toMatchObject({ name: "晚回應保留草稿", geometry: definitions[0][1] });
  } finally {
    release();
    await pending?.catch(() => {});
    await request.delete(`${API_BASE}/api/projects/${project.id}`, { headers });
  }
});

test("legacy point can edit its name, description, association and symbol then reload without changing geometry", async ({
  page,
  request,
}, testInfo) => {
  const { project, event, items } = await fixture(request, page);
  try {
    const dialog = await editor(page, "舊觀測點");
    await dialog.getByLabel("標註名稱", { exact: true }).fill("紅色三角測點");
    await dialog.getByLabel("標註說明", { exact: true }).fill("重新調整樣式");
    await dialog.getByLabel("關聯紀錄", { exact: true }).selectOption(event.id);
    await dialog.getByLabel("外框顏色", { exact: true }).fill("#b42318");
    await dialog.getByLabel("填色顏色", { exact: true }).fill("#f79009");
    await dialog.getByLabel("線寬", { exact: true }).fill("4");
    await dialog.getByLabel("外框透明度", { exact: true }).fill("0.6");
    await dialog.getByLabel("填色透明度", { exact: true }).fill("0.7");
    await dialog.getByLabel("線條樣式", { exact: true }).selectOption("dash");
    await dialog.getByLabel("點形狀", { exact: true }).selectOption("triangle");
    await dialog.getByLabel("點大小", { exact: true }).fill("30");
    await save(dialog);
    const point = (await stored(request, project)).find(
      (f) => f.id === items[0].id,
    );
    expect(point).toMatchObject({
      name: "紅色三角測點",
      description: "重新調整樣式",
      event_id: event.id,
      geometry: definitions[0][1],
      style: {
        color: "#b42318",
        fillColor: "#f79009",
        weight: 4,
        opacity: 0.6,
        fillOpacity: 0.7,
        lineStyle: "dash",
        pointShape: "triangle",
        pointSize: 30,
      },
    });
    const { features: reloaded } = await reloadAnnotations(page, project);
    expect(reloaded).toContainEqual(
      expect.objectContaining({
        id: point.id,
        name: "紅色三角測點",
        geometry: point.geometry,
      }),
    );
    const reopened = await editor(page, "紅色三角測點");
    await expect(reopened.getByLabel("關聯紀錄", { exact: true })).toHaveValue(
      event.id,
    );
    await expect(reopened.getByLabel("點形狀", { exact: true })).toHaveValue(
      "triangle",
    );
    await page.screenshot({
      path: testInfo.outputPath("annotation-style-editor-desktop.png"),
    });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath("annotation-style-editor-mobile.png"),
    });
    await reopened.getByRole("button", { name: "取消", exact: true }).click();
    const symbol = page.locator(
      '.leaflet-marker-icon[title="標註：紅色三角測點"] .annotation-point-symbol',
    );
    await expect(symbol).toHaveAttribute("data-point-shape", "triangle");
    await expect(symbol.locator("polygon")).toHaveAttribute(
      "stroke",
      "#b42318",
    );
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  } finally {
    await fetch(`${API_BASE}/api/projects/${project.id}`, {
      method: "DELETE",
      headers,
    });
  }
});

test("line and polygon styles render and persist while imported KML remains editable and exports styles", async ({
  page,
  request,
}) => {
  const { project, items } = await fixture(request, page);
  try {
    for (const [name, color, width, opacity, lineStyle] of [
      ["舊巡查線", "#16803c", "3", "0.5", "dot"],
      ["舊調查面", "#9333ea", "6", "0.8", "dash"],
    ]) {
      const dialog = await editor(page, name);
      await dialog.getByLabel("外框顏色", { exact: true }).fill(color);
      await dialog.getByLabel("線寬", { exact: true }).fill(width);
      await dialog.getByLabel("外框透明度", { exact: true }).fill(opacity);
      await dialog
        .getByLabel("線條樣式", { exact: true })
        .selectOption(lineStyle);
      if (name === "舊調查面") {
        await dialog.getByLabel("填色顏色", { exact: true }).fill("#d8b4fe");
        await dialog.getByLabel("填色透明度", { exact: true }).fill("0.4");
      }
      await save(dialog);
    }
    await expect(page.locator("path.annotation-LineString")).toHaveAttribute(
      "stroke",
      "#16803c",
    );
    await expect(page.locator("path.annotation-LineString")).toHaveAttribute(
      "stroke-opacity",
      "0.5",
    );
    await expect(page.locator("path.annotation-LineString")).toHaveAttribute(
      "stroke-dasharray",
      /\d/,
    );
    await expect(page.locator("path.annotation-Polygon")).toHaveAttribute(
      "fill",
      "#d8b4fe",
    );
    const rows = await stored(request, project);
    expect(rows.find((f) => f.id === items[1].id).geometry).toEqual(
      definitions[1][1],
    );
    const download = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "匯出 KML／KMZ", exact: true })
      .click();
    const exportDialog = page.getByRole("dialog", {
      name: "匯出地圖標註",
      exact: true,
    });
    await exportDialog.getByLabel("管理員金鑰", { exact: true }).fill(key);
    await exportDialog
      .getByRole("button", { name: "驗證並匯出", exact: true })
      .click();
    const exported = readKml(
      await readFile(await (await download).path(), "utf8"),
    );
    expect(exported.find((f) => f.name === "舊調查面").style).toMatchObject({
      color: "#9333ea",
      fillColor: "#d8b4fe",
      weight: 6,
      opacity: 0.8,
      fillOpacity: 0.4,
      lineStyle: "dash",
    });
    await page.getByLabel("匯入 KML 或 KMZ", { exact: true }).setInputFiles({
      name: "styled.kml",
      mimeType: "application/vnd.google-earth.kml+xml",
      buffer: Buffer.from(writeKml([{ ...exported[1], name: "重新匯入線" }])),
    });
    const importDialog = page.getByRole("dialog", {
      name: "儲存地圖標註",
      exact: true,
    });
    await importDialog.getByLabel("管理員金鑰", { exact: true }).fill(key);
    await save(importDialog);
    const imported = await editor(page, "重新匯入線");
    await expect(imported.getByLabel("外框顏色", { exact: true })).toHaveValue(
      exported[1].style.color,
    );
    await imported.getByLabel("標註名稱", { exact: true }).fill("重載後可改線");
    await save(imported);
    // A fast feature read alone does not finish the workspace's joint reload.
    // Keep the event read pending beyond a UI assertion, within the API budget.
    await page.route(
      `**/api/projects/${project.id}/events?*`,
      async (route) => {
        const started = performance.now(),
          response = await route.fetch(),
          holdMs = Math.max(0, Math.ceil(7000 - (performance.now() - started)));
        if (holdMs) await new Promise((resolve) => setTimeout(resolve, holdMs));
        await route.fulfill({ response });
      },
    );
    const { features: reloaded } = await reloadAnnotations(page, project);
    expect(reloaded).toContainEqual(
      expect.objectContaining({
        name: "重載後可改線",
        geometry: exported[1].geometry,
        style: expect.objectContaining(exported[1].style),
      }),
    );
    await expect(
      page.getByRole("button", { name: "編輯標註：重載後可改線", exact: true }),
    ).toBeVisible();
  } finally {
    await fetch(`${API_BASE}/api/projects/${project.id}`, {
      method: "DELETE",
      headers,
    });
  }
});

test("individual annotation switches keep the full management list and never write public data", async ({
  page,
  request,
}) => {
  const { project } = await fixture(request, page);
  try {
    const before = await stored(request, project);
    const toggle = page.getByRole("checkbox", {
      name: "顯示標註：舊觀測點",
      exact: true,
    });
    await expect(toggle).toBeChecked();
    await toggle.uncheck();
    await expect(
      page.locator('.leaflet-marker-icon[title="標註：舊觀測點"]'),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "編輯標註：舊觀測點", exact: true }),
    ).toBeVisible();
    await toggle.check();
    await expect(
      page.locator('.leaflet-marker-icon[title="標註：舊觀測點"]'),
    ).toHaveCount(1);
    expect(await stored(request, project)).toEqual(before);
  } finally {
    await fetch(`${API_BASE}/api/projects/${project.id}`, {
      method: "DELETE",
      headers,
    });
  }
});

test("selected records, edits, new imports and map extent respect annotation associations and individual switches", async ({
  page,
  request,
}) => {
  const { project, event, items } = await fixture(request, page);
  try {
    const otherResponse = await request.post(
      `${API_BASE}/api/projects/${project.id}/events`,
      {
        headers,
        data: {
          title: "第二筆觀測紀錄",
          description: "第二筆",
          occurred_at: "2026-12-03T02:00:00Z",
        },
      },
    );
    expect(otherResponse.status()).toBe(201);
    const other = await otherResponse.json();
    expect(
      (
        await request.put(`${API_BASE}/api/features/${items[0].id}`, {
          headers,
          data: { event_id: event.id },
        })
      ).status(),
    ).toBe(200);
    expect(
      (
        await request.put(`${API_BASE}/api/features/${items[1].id}`, {
          headers,
          data: { event_id: other.id },
        })
      ).status(),
    ).toBe(200);
    await page.reload();
    await openAnnotations(page);
    await page
      .getByRole("button", { name: "關閉標註管理", exact: true })
      .click();
    await readRecord(page, "關聯觀測紀錄");
    await page
      .getByRole("button", { name: "關閉事件網頁", exact: true })
      .click();
    await expect(page.locator(".annotation-layer")).toHaveCount(2);
    await openAnnotations(page);
    await expect(page.locator(".annotation-card")).toHaveCount(3);
    await expect(
      page
        .getByRole("article", { name: "標註資訊：舊巡查線", exact: true })
        .getByText("目前選取紀錄外", { exact: true }),
    ).toBeVisible();
    const edited = await editor(page, "舊觀測點");
    await edited.getByLabel("關聯紀錄", { exact: true }).selectOption(other.id);
    await save(edited);
    await expect(page.locator(".annotation-layer")).toHaveCount(1);
    await page
      .getByRole("checkbox", { name: "顯示標註：舊巡查線", exact: true })
      .uncheck();
    await page
      .getByRole("button", { name: "關閉標註管理", exact: true })
      .click();
    await readRecord(page, "第二筆觀測紀錄");
    await page
      .getByRole("button", { name: "關閉事件網頁", exact: true })
      .click();
    await expect(page.locator(".annotation-layer")).toHaveCount(2);
    await expect(page.locator("path.annotation-LineString")).toHaveCount(0);
    await page.getByRole("button", { name: "專案範圍", exact: true }).click();
    await expect(page.locator(".annotation-layer")).toHaveCount(2);
    await expect(page.locator("path.annotation-LineString")).toHaveCount(0);
    await readRecord(page, "關聯觀測紀錄");
    await page
      .getByRole("button", { name: "關閉事件網頁", exact: true })
      .click();
    await openAnnotations(page);
    await page.getByLabel("匯入 KML 或 KMZ", { exact: true }).setInputFiles({
      name: "related.kml",
      mimeType: "application/vnd.google-earth.kml+xml",
      buffer: Buffer.from(
        writeKml([
          {
            name: "新增紀錄B測點",
            description: "保持目前篩選",
            geometry: definitions[0][1],
          },
        ]),
      ),
    });
    const imported = page.getByRole("dialog", {
      name: "儲存地圖標註",
      exact: true,
    });
    await imported
      .getByLabel("關聯紀錄", { exact: true })
      .selectOption(other.id);
    await imported.getByLabel("管理員金鑰", { exact: true }).fill(key);
    await save(imported);
    await expect(page.locator(".annotation-card")).toHaveCount(4);
    await expect(page.locator(".annotation-layer")).toHaveCount(1);
    await expect(
      page
        .getByRole("article", { name: "標註資訊：新增紀錄B測點", exact: true })
        .getByText("目前選取紀錄外", { exact: true }),
    ).toBeVisible();
  } finally {
    await fetch(`${API_BASE}/api/projects/${project.id}`, {
      method: "DELETE",
      headers,
    });
  }
});

test("a queued close event from an earlier annotation editor cannot clear a reopened form", async ({
  page,
  request,
}) => {
  const { project, items } = await fixture(request, page);
  try {
    await editor(page, "舊觀測點");
    await page.evaluate(() => {
      document.querySelector("dialog[open]").close();
      document.querySelector('button[aria-label="編輯標註：舊觀測點"]').click();
    });
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    const reopened = page.getByRole("dialog", {
      name: "編輯地圖標註",
      exact: true,
    });
    await expect(reopened).toBeVisible();
    await expect(reopened.getByLabel("標註名稱", { exact: true })).toHaveValue(
      "舊觀測點",
    );
    await reopened
      .getByLabel("標註名稱", { exact: true })
      .fill("重新開啟後保留");
    await save(reopened);
    const rows = await stored(request, project);
    expect(rows).toHaveLength(3);
    expect(rows.find((feature) => feature.id === items[0].id)).toMatchObject({
      name: "重新開啟後保留",
      geometry: definitions[0][1],
    });
  } finally {
    await fetch(`${API_BASE}/api/projects/${project.id}`, {
      method: "DELETE",
      headers,
    });
  }
});

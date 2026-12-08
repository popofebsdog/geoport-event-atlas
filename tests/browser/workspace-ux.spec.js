import { recordStep } from "./support/forms";
import {
  readRecord,
  selectRecordKind,
  showRecordManagement,
  enterEditMode,
} from "./support/records";
import { test, expect } from "@playwright/test";
const project = {
  id: "ux-project",
  name: "大曼現地紀錄",
  lat: 24.67,
  lng: 121.41,
  kind: "area",
  created_at: "2026-12-04T00:00:00Z",
};
const events = [
  {
    id: "ux-one",
    title: "邊坡現況觀測",
    category: "other",
    lat: 24.67,
    lng: 121.41,
  },
  {
    id: "ux-two",
    title: "雨量觀測紀錄",
    category: "rainfall",
    lat: 24.671,
    lng: 121.411,
  },
].map((event, i) => ({
  ...event,
  project_id: project.id,
  description: "以現地紀錄判讀，保留原始來源與日期。",
  occurred_at: `2026-12-03T0${i + 1}:00:00Z`,
  date_precision: "datetime",
  record_kind: "event",
  url: "",
  photos: [],
  source: "現地調查",
  created_at: "2026-12-04T00:00:00Z",
}));
const tile = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
  "base64",
);
async function fixture(page, records = events) {
  // Keep a reproducible date while Leaflet's Date.now-based flight advances.
  await page.clock.setSystemTime(new Date("2026-12-04T02:00:00Z"));
  await page.route("https://**/*", (route) =>
    route.fulfill({ contentType: "image/png", body: tile }),
  );
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const value =
      path === "/api/projects"
        ? { items: [project], next: null }
        : path.endsWith("/events")
          ? { items: records, next: null }
          : path.endsWith("/features")
            ? { items: [], next: null }
            : {};
    return route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      json: value,
    });
  });
  await page.goto(`/#/projects/${project.id}`);
  await expect(
    page.getByRole("heading", { name: project.name, exact: true }),
  ).toBeVisible();
}
async function timeline(page) {
  const tab = page.getByRole("button", { name: "時間軸", exact: true });
  if (await tab.isVisible()) await tab.click();
}

for (const width of [1280, 390])
  test(`${width}px overview follows the same map-first layout with usable create and north controls`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await fixture(page);
    await page
      .getByRole("button", { name: "所有地區專案", exact: true })
      .click();
    const [map, information] = await Promise.all([
      page.locator(".overview-map-panel").boundingBox(),
      page.locator(".overview-places").boundingBox(),
    ]);
    if (width > 700) {
      expect(map.x + map.width).toBeLessThanOrEqual(information.x);
      expect(map.y).toBe(information.y);
    } else {
      expect(map.y + map.height).toBeLessThanOrEqual(information.y);
      expect(map.width).toBeGreaterThan(300);
    }
    for (const control of [
      page.getByRole("button", { name: "點擊地圖建立專案", exact: true }),
      page.getByLabel("指北針", { exact: true }),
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
    const create = page.getByRole("button", {
      name: "點擊地圖建立專案",
      exact: true,
    });
    await create.focus();
    await create.press("Enter");
    const cancel = page.getByRole("button", { name: "取消選點", exact: true });
    await expect(cancel).toHaveAttribute("aria-pressed", "true");
    await cancel.press("Enter");
    await expect(create).toHaveAttribute("aria-pressed", "false");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  });

for (const width of [1280, 390])
  test(`${width}px Taiwan fills the initial overview and returning or refreshing preserves the camera`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const regions = [
      { id: "taiwan-north", name: "臺灣北側取景點", lat: 25.3, lng: 121.6 },
      { id: "taiwan-south", name: "臺灣南側取景點", lat: 22, lng: 120.8 },
    ];
    let lists = 0;
    await page.route("https://**/*", (route) => route.abort());
    await page.route("**/api/**", (route) => {
      const isProjects =
        new URL(route.request().url()).pathname === "/api/projects";
      if (isProjects) lists++;
      return route.fulfill({
        headers: { "Access-Control-Allow-Origin": "*" },
        json: { items: isProjects ? regions : [], next: null },
      });
    });
    await page.goto("/");
    const map = page.locator("#overview-map"),
      north = page.getByTitle(regions[0].name, { exact: true }),
      south = page.getByTitle(regions[1].name, { exact: true });
    await expect(north).toBeVisible();
    const [bounds, northBounds, southBounds] = await Promise.all([
      map.boundingBox(),
      north.boundingBox(),
      south.boundingBox(),
    ]);
    expect(
      Math.abs(southBounds.y - northBounds.y) / bounds.height,
    ).toBeGreaterThan(0.55);
    await expect(north).toBeInViewport({ ratio: 1 });
    await expect(south).toBeInViewport({ ratio: 1 });
    await expect(page.getByText("地理資料工作區", { exact: true })).toHaveCount(
      0,
    );
    const overviewSource = await (
      await page.request.get("/src/components/RegionOverview.vue")
    ).text();
    const leafletPath = overviewSource.match(
      /from ["']([^"']*\/leaflet\.js[^"']*)["']/,
    )[1];
    await page.evaluate(async (path) => {
      const { default: library } = await import(path), original = library.Map.prototype.flyTo;
      library.Map.prototype.flyTo = function (point, zoom, options) {
        if (this.getContainer().id === "overview-map") {
          const map = this;
          const state = window.overviewZoomState = {
            startZoom: map.getZoom(), targetZoom: zoom, settled: false,
          };
          const completed = () => {
            if (Math.abs(map.getZoom() - zoom) >= .001 ||
              map.latLngToContainerPoint(point)
                .distanceTo(map.getSize().divideBy(2)) > 1) return;
            state.settled = true;
            map.off("moveend", completed);
          };
          map.on("moveend", completed);
        }
        return original.call(this, point, zoom, options);
      };
    }, leafletPath);
    await page.getByRole("button", { name: "Zoom in", exact: true }).click();
    // Marker existence does not mean the 120 ms camera flight has finished.
    // Save the final view, so returning is compared with the same real camera.
    await expect.poll(() => page.evaluate(() => window.overviewZoomState?.settled)).toBe(true);
    const zoom = await page.evaluate(() => window.overviewZoomState);
    expect(zoom.targetZoom).toBe(zoom.startZoom + .25);
    const position = async () => {
      const [point, frame] = await Promise.all([
        north.boundingBox(),
        map.boundingBox(),
      ]);
      return point && frame
        ? { x: point.x - frame.x, y: point.y - frame.y }
        : null;
    };
    await expect.poll(position).not.toBeNull();
    const saved = await position();
    await page.locator('[data-project-id="taiwan-north"]').click();
    await page
      .getByRole("button", { name: "所有地區專案", exact: true })
      .click();
    await expect
      .poll(async () => {
        const current = await position();
        return current
          ? Math.hypot(current.x - saved.x, current.y - saved.y)
          : Infinity;
      })
      .toBeLessThan(2);
    await page.getByRole("button", { name: "重新同步", exact: true }).click();
    await expect.poll(() => lists).toBeGreaterThan(1);
    await expect
      .poll(async () => {
        const current = await position();
        return current
          ? Math.hypot(current.x - saved.x, current.y - saved.y)
          : Infinity;
      })
      .toBeLessThan(2);
  });

for (const width of [1280, 390])
  test(`${width}px brand presents the complete GeoPORT investigation title together`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await fixture(page);
    const brand = page.getByRole("link", {
      name: "GeoPORT 調查報告記事",
      exact: true,
    });
    await expect(brand).toBeVisible();
    await expect(page).toHaveTitle("GeoPORT 調查報告記事");
    await expect(
      brand.getByText("GeoPORT 調查報告記事", { exact: true }),
    ).toBeVisible();
    await expect(page.locator(".brand-description")).toHaveCount(0);
    const titleBounds = await brand.boundingBox(),
      actions = await page.locator(".header-actions").boundingBox();
    expect(titleBounds.x + titleBounds.width).toBeLessThanOrEqual(actions.x);
    await expect(page.getByLabel("外觀", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "重新同步", exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  });

for (const width of [900, 1280, 1600])
  test(`${width}px workspace consistently places the map left and history or reader right`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await fixture(page);
    const map = page.locator(".project-map-panel"),
      history = page.locator(".timeline-panel");
    const beforeMap = await map.boundingBox(),
      beforeHistory = await history.boundingBox();
    expect(beforeMap.x + beforeMap.width).toBeLessThanOrEqual(beforeHistory.x);
    expect(beforeMap.y).toBe(beforeHistory.y);
    const reader = await readRecord(page, events[0].title);
    const readingMap = await map.boundingBox(),
      information = await reader.boundingBox();
    expect(readingMap.x + readingMap.width).toBeLessThanOrEqual(information.x);
    expect(information.x + information.width).toBeLessThanOrEqual(width);
    await page
      .getByRole("button", { name: "關閉事件網頁", exact: true })
      .click();
    const afterMap = await map.boundingBox(),
      afterHistory = await history.boundingBox();
    expect(afterMap.x + afterMap.width).toBeLessThanOrEqual(afterHistory.x);
  });

test("390px workspace preserves readable full-width views and maps above the reader", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixture(page);
  const map = page.locator(".project-map-panel"),
    history = page.locator(".timeline-panel");
  expect((await map.boundingBox()).width).toBeGreaterThan(300);
  await timeline(page);
  expect((await history.boundingBox()).width).toBeGreaterThan(300);
  await expect(map).not.toBeVisible();
  const reader = await readRecord(page, events[0].title);
  const mapBounds = await map.boundingBox(),
    readerBounds = await reader.boundingBox();
  expect(mapBounds.y + mapBounds.height).toBeLessThanOrEqual(readerBounds.y);
  expect(readerBounds.y + readerBounds.height).toBeLessThanOrEqual(844);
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
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("passive history separates stored photos, GIFs and unknown media using MIME metadata", async ({
  page,
}) => {
  await fixture(page, [
    {
      ...events[0],
      photos: ["still", "animation", "legacy"],
      photo_media: [
        { id: "still", mime: "image/png" },
        { id: "animation", mime: "image/gif" },
      ],
    },
    {
      ...events[1],
      photos: ["only-gif"],
      photo_media: [{ id: "only-gif", mime: "image/gif" }],
    },
  ]);
  const mixed = page.getByRole("article", {
    name: events[0].title,
    exact: true,
  });
  await expect(mixed.locator(".record-photo-count")).toHaveText(
    "1 張照片 · 1 個 GIF · 1 個未知媒體",
  );
  const gif = page.getByRole("article", { name: events[1].title, exact: true });
  await expect(gif.locator(".record-photo-count")).toHaveText("1 個 GIF");
  await expect(gif).not.toContainText("張照片");
});

test("history cards present information without opening the reader or moving focus", async ({
  page,
}) => {
  await fixture(page);
  await expect(page.locator(".timeline article.event-card")).toHaveCount(2);
  const history = page.locator(".timeline article.event-card").first();
  await expect(history).toHaveAttribute("tabindex", "-1");
  await history.click();
  await expect(
    page.getByRole("dialog", { name: "事件網頁閱讀區", exact: true }),
  ).toHaveCount(0);
  await expect(page.locator("#map .event-pin.focused")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^定位事件：/ })).toHaveCount(
    0,
  );
  await expect(history).not.toContainText("查看紀錄");
  await showRecordManagement(page);
  await expect(
    page.getByRole("button", { name: "紀錄操作：邊坡現況觀測", exact: true }),
  ).toBeVisible();
});

test("record forms and timeline use record kinds and dates without the legacy event type", async ({
  page,
}) => {
  await fixture(page);
  await page.locator(".timeline-filters > summary").click();
  await expect(page.getByLabel("事件類型", { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("起日", { exact: true })).toBeVisible();
  await expect(page.locator(".event-card .event-type-badge")).toHaveText([
    "事件時間軸",
    "事件時間軸",
  ]);
  await enterEditMode(page);
  await page.getByRole("button", { name: "＋ 新增事件", exact: true }).click();
  const form = page.locator("dialog[open]");
  await expect(form.getByLabel("事件類型", { exact: true })).toHaveCount(0);
  await expect(
    form.getByLabel("主類型", { exact: true }).locator("option"),
  ).toHaveCount(4);
  await form.getByLabel("標題", {exact:true}).fill("日期欄位驗收");
  await recordStep(form,2);
  await expect(form.getByLabel("日期（選填）", { exact: true })).toBeVisible();
});

for (const width of [1280, 390])
  test(`${width}px project actions are directly available and retain administrator dialogs`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await fixture(page);
    await timeline(page);
    await enterEditMode(page);
    await expect(
      page.getByRole("button", { name: "專案操作", exact: true }),
    ).toHaveCount(0);
    for (const name of ["匯出專案", "編輯地區", "刪除地區"]) {
      const action = page.getByRole("button", { name, exact: true });
      await expect(action).toBeVisible();
      expect((await action.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    await page.getByRole("button", { name: "匯出專案", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "匯出紀錄", exact: true });
    await expect(
      dialog.getByLabel("管理員金鑰", { exact: true }),
    ).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "驗證並匯出", exact: true }),
    ).toBeDisabled();
    await dialog.getByRole("button", { name: "取消", exact: true }).click();
    await page.getByRole("button", { name: "編輯地區", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "編輯地區專案", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "關閉表單", exact: true }).click();
    await page.getByRole("button", { name: "刪除地區", exact: true }).click();
    const deletion = page.getByRole("dialog", {
      name: "刪除地區",
      exact: true,
    });
    await expect(
      deletion.getByLabel("管理員金鑰", { exact: true }),
    ).toBeVisible();
    await expect(
      deletion.getByRole("button", { name: "確認刪除", exact: true }),
    ).toBeDisabled();
  });

test("filter summary stays visible and clearing restores matching map and timeline with keyboard focus", async ({
  page,
}) => {
  await fixture(page, [
    events[0],
    { ...events[1], occurred_at: "2026-12-04T02:00:00Z" },
  ]);
  const summary = page.getByRole("region", { name: "篩選摘要", exact: true });
  await expect(summary).toContainText("清單與地圖");
  await page.locator(".timeline-filters > summary").click();
  await page.getByLabel("起日", { exact: true }).fill("2026-12-04");
  await expect(page.locator(".timeline .event-card")).toHaveCount(1);
  await expect(page.locator(".event-pin")).toHaveCount(1);
  await page.locator(".timeline-filters > summary").click();
  await expect(summary).toContainText("2026-12-04");
  await summary.getByRole("button", { name: "清除篩選", exact: true }).click();
  await expect(page.locator(".timeline .event-card")).toHaveCount(2);
  await expect(page.locator(".event-pin")).toHaveCount(2);
  await expect(page.getByLabel("起日", { exact: true })).toBeFocused();
});

test("workspace header keeps the project title without redundant context labels", async ({
  page,
}) => {
  await fixture(page);
  await expect(page.locator(".workspace-summary")).toHaveCount(0);
  await expect(page.locator(".project-title .workspace-eyebrow")).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("heading", { name: project.name, exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "所有地區專案", exact: true }),
  ).toBeVisible();
});

for (const width of [1280, 390])
  test(`${width}px overview project creation stays clear of the compass`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await fixture(page);
    await page
      .getByRole("button", { name: "所有地區專案", exact: true })
      .click();
    const create = page.locator(".overview-map-create");
    await expect(create).toBeInViewport();
    const [button, compass] = await Promise.all([
      create.boundingBox(),
      page.getByLabel("指北針", { exact: true }).boundingBox(),
    ]);
    expect(
      button.x + button.width <= compass.x ||
        compass.x + compass.width <= button.x ||
        button.y + button.height <= compass.y ||
        compass.y + compass.height <= button.y,
    ).toBe(true);
    expect(button.height).toBeGreaterThanOrEqual(44);
    await expect(create).toHaveAccessibleName("點擊地圖建立專案");
    for (const mode of ["light", "dark"]) {
      await page.getByLabel("外觀", { exact: true }).selectOption(mode);
      await expect(create).toBeInViewport();
      await page.screenshot({
        path: testInfo.outputPath(`overview-${mode}.png`),
      });
    }
    await create.click();
    await expect(
      page.getByRole("button", { name: "取消選點", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await page.locator("#overview-map").click({ position: { x: 160, y: 150 } });
    await expect(
      page.getByRole("heading", { name: "建立地區專案", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "關閉表單", exact: true }).click();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  });

test("no results and empty classes offer a clear next step without hiding filters", async ({
  page,
}) => {
  await fixture(page);
  await page.locator(".timeline-filters > summary").click();
  await page.getByLabel("起日", { exact: true }).fill("2027-01-01");
  const empty = page.getByRole("status", {
    name: "沒有符合的紀錄",
    exact: true,
  });
  await expect(empty).toBeVisible();
  await empty.getByRole("button", { name: "清除篩選", exact: true }).click();
  await expect(page.locator(".timeline .event-card")).toHaveCount(2);
  await enterEditMode(page);
  await expect(
    page.getByRole("button", { name: "地圖選點新增事件", exact: true }),
  ).toBeVisible();
  for (const kind of ["現地調查", "模擬與分析", "研判成果"]) {
    await selectRecordKind(page, kind);
    await expect(
      page.getByRole("button", { name: `地圖選點新增${kind}`, exact: true }),
    ).toBeVisible();
  }
  await page
    .getByRole("button", { name: "地圖選點新增研判成果", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "請在地圖上點選紀錄位置", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "取消選點", exact: true }).click();
  await expect(
    page.getByRole("status", { name: "尚無此類資料", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "新增此類紀錄", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "新增研判成果", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "關閉表單", exact: true }).click();
});

test("selection is labelled and record management remains keyboard accessible behind a secondary menu", async ({
  page,
}) => {
  await fixture(page);
  await readRecord(page, "邊坡現況觀測");
  await page.getByRole("button", { name: "關閉事件網頁", exact: true }).click();
  const card = page.locator('[data-event-id="ux-one"] .event-card');
  await expect(card).toHaveAttribute("aria-current", "step");
  await expect(card.getByText("目前選取", { exact: true })).toBeVisible();
  await showRecordManagement(page);
  const menu = page.getByRole("button", {
    name: "紀錄操作：邊坡現況觀測",
    exact: true,
  });
  await menu.focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("button", { name: "編輯事件：邊坡現況觀測", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "刪除事件：邊坡現況觀測", exact: true }),
  ).toBeVisible();
  expect(
    await menu.evaluate((node) =>
      parseFloat(getComputedStyle(node).outlineWidth),
    ),
  ).toBeGreaterThanOrEqual(2);
  await page
    .getByRole("button", { name: "刪除事件：邊坡現況觀測", exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "刪除事件", exact: true }),
  ).toBeVisible();
});

test("theme follows the system, remembers a manual choice, and never filters map imagery", async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await fixture(page);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const theme = page.getByLabel("外觀", { exact: true });
  await expect(theme).toHaveValue("system");
  await expect(page.locator(".event-card").first()).toHaveCSS(
    "background-color",
    "rgb(31, 31, 31)",
  );
  await page.screenshot({ path: testInfo.outputPath("desktop-dark.png") });
  await theme.selectOption("light");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(theme).toHaveValue("light");
  await page.screenshot({ path: testInfo.outputPath("desktop-light.png") });
  await theme.selectOption("system");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  const filtered = await page.locator(".leaflet-tile").evaluateAll((tiles) =>
    tiles.some((tile) => {
      for (let node = tile; node; node = node.parentElement)
        if (getComputedStyle(node).filter !== "none") return true;
      return false;
    }),
  );
  expect(filtered).toBe(false);
});

test("390px light and dark workspaces have reachable 44px controls and no page overflow", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixture(page);
  await timeline(page);
  for (const mode of ["light", "dark"]) {
    await page.getByLabel("外觀", { exact: true }).selectOption(mode);
    await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
    await expect(page.locator(".event-card").first()).toHaveCSS(
      "background-color",
      mode === "dark" ? "rgb(31, 31, 31)" : "rgb(255, 255, 255)",
    );
    await showRecordManagement(page);
    const menu = page.getByRole("button", {
      name: "紀錄操作：邊坡現況觀測",
      exact: true,
    });
    expect((await menu.boundingBox()).height).toBeGreaterThanOrEqual(44);
    expect(
      (await page.locator(".timeline-filters > summary").boundingBox()).height,
    ).toBeGreaterThanOrEqual(44);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`mobile-${mode}.png`) });
  }
});

test("dark map control source notes remain readable against their panel", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await fixture(page);
  await page.getByRole("button", { name: "地圖圖層", exact: true }).click();
  await page.getByRole("tab", { name: "地質資料", exact: true }).click();
  const contrast = await page
    .locator(".layer-source-note")
    .first()
    .evaluate((node) => {
      const luminance = (value) => {
        const rgb = value
          .match(/[\d.]+/g)
          .slice(0, 3)
          .map(Number)
          .map((n) => {
            const c = n / 255;
            return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
          });
        return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
      };
      const a = luminance(getComputedStyle(node).color),
        b = luminance(
          getComputedStyle(node.closest(".layer-popover")).backgroundColor,
        );
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
  expect(contrast).toBeGreaterThanOrEqual(4.5);
});

test("dark secondary delete actions remain readable", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await fixture(page);
  await showRecordManagement(page);
  await page
    .getByRole("button", { name: "紀錄操作：邊坡現況觀測", exact: true })
    .click();
  const contrast = await page
    .getByRole("button", { name: "刪除事件：邊坡現況觀測", exact: true })
    .evaluate((node) => {
      const luminance = (value) => {
        const rgb = value
          .match(/[\d.]+/g)
          .slice(0, 3)
          .map(Number)
          .map((n) => {
            const c = n / 255;
            return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
          });
        return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
      };
      const a = luminance(getComputedStyle(node).color),
        b = luminance(
          getComputedStyle(node.closest(".timeline-panel")).backgroundColor,
        );
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
  expect(contrast).toBeGreaterThanOrEqual(4.5);
});

for (const width of [1280, 390]) {
  test(`${width}px manual rail scrolling remains passive and preserves the filter context`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const records = Array.from({ length: 8 }, (_, index) => ({
      ...events[0],
      id: `ux-long-${index}`,
      title: `長清單紀錄 ${index + 1}`,
      description: "現地紀錄與長說明，確認導覽時仍看得見篩選範圍。".repeat(8),
      lat: 24.67 + index * 0.001,
      lng: 121.41 + index * 0.001,
    }));
    const writes = [];
    page.on("request", (request) => {
      if (
        request.url().includes("/api/") &&
        !["GET", "OPTIONS"].includes(request.method())
      )
        writes.push(request.url());
    });
    await fixture(page, records);
    await timeline(page);
    const panel = page.locator(".timeline-panel");
    await expect(
      page.getByRole("button", { name: "捲動導覽", exact: true }),
    ).toHaveCount(0);
    const mapTab = page.getByRole("button", { name: "地圖", exact: true });
    if (await mapTab.isVisible()) await mapTab.click();
    await expect(page.locator(".history-track .event-card")).toHaveCount(8);
    const markerStyle = await page
      .locator("#map .leaflet-marker-icon")
      .first()
      .getAttribute("style");
    const track = page.locator(".history-track");
    await track.focus();
    await page.keyboard.press("End");
    await expect
      .poll(() => track.evaluate((node) => node.scrollLeft))
      .toBeGreaterThan(300);
    await expect(
      page.locator("#map .leaflet-marker-icon").first(),
    ).toHaveAttribute("style", markerStyle);
    await expect(page.locator(".history-track .event-card.chosen")).toHaveCount(
      0,
    );
    await expect(
      page.getByRole("dialog", { name: "事件網頁閱讀區", exact: true }),
    ).toHaveCount(0);
    expect(writes).toEqual([]);
    await timeline(page);
    await expect
      .poll(async () => {
        const summary = await page
            .getByRole("region", { name: "篩選摘要", exact: true })
            .boundingBox(),
          bounds = await panel.boundingBox();
        return (
          !!summary &&
          !!bounds &&
          summary.y >= bounds.y &&
          summary.y + summary.height <= bounds.y + bounds.height
        );
      })
      .toBe(true);
  });
}

test("clearing persistent filters returns keyboard focus to a visible field", async ({
  page,
}) => {
  const records = Array.from({ length: 8 }, (_, index) => ({
    ...events[0],
    id: `ux-clear-${index}`,
    title: `清除焦點紀錄 ${index + 1}`,
    description: events[0].description.repeat(8),
  }));
  await fixture(page, records);
  await page.locator(".timeline-filters > summary").click();
  await page.getByLabel("起日", { exact: true }).fill("2026-12-03");
  await page.locator(".timeline-filters > summary").click();
  await expect(
    page.getByRole("button", { name: "捲動導覽", exact: true }),
  ).toHaveCount(0);
  const track = page.locator(".history-track");
  await track.focus();
  await page.keyboard.press("End");
  await expect
    .poll(() => track.evaluate((node) => node.scrollLeft))
    .toBeGreaterThan(0);
  await page
    .getByRole("region", { name: "篩選摘要", exact: true })
    .getByRole("button", { name: "清除篩選", exact: true })
    .click();
  const field = page.getByLabel("起日", { exact: true });
  await expect(field).toBeFocused();
  await expect(field).toBeInViewport({ ratio: 1 });
});

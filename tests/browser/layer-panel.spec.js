import { test, expect } from "@playwright/test";
import { enterEditMode } from "./support/records";

const longName = "北側道路沿線現地調查範圍與後續追蹤位置".repeat(3);
const names = ["觀測位置", longName];
const project = {
  id: "layers-project",
  name: "圖層操作驗收",
  lat: 24.67,
  lng: 121.41,
};
const tile = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
  "base64",
);
async function fixture(page, legendItems = [], { edit = false } = {}) {
  await page.route("https://**/*", (route) =>
    route.fulfill({ contentType: "image/png", body: tile }),
  );
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const value =
      path === "/api/projects"
        ? { items: [project] }
        : path.endsWith("/events")
          ? {
              items: [
                {
                  id: "layer-event",
                  project_id: project.id,
                  title: "追蹤事件",
                  record_kind: "event",
                  category: "other",
                  occurred_at: "2026-12-03T00:00:00Z",
                  date_precision: "datetime",
                  lat: 24.67,
                  lng: 121.41,
                  photos: [],
                },
              ],
            }
          : path.endsWith("/features")
            ? {
                items: names.map((name, i) => ({
                  id: `annotation-${i}`,
                  project_id: project.id,
                  name,
                  description: "現地調查紀錄",
                  event_id: null,
                  style: { color: "#245fa8" },
                  geometry: {
                    type: "Point",
                    coordinates: [121.41 + i * 0.001, 24.67],
                  },
                })),
              }
            : {
                items: legendItems,
                scale: "1:50,000",
                sourceUrl:
                  "https://geomap.gsmma.gov.tw/gsb108-1/list_service.cfm",
              };
    return route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      json: { ...value, next: null },
    });
  });
  await page.goto(`/#/projects/${project.id}`);
  await expect(
    page.getByRole("heading", { name: project.name, exact: true }),
  ).toBeVisible();
  if (edit) await enterEditMode(page);
  await page.getByRole("button", { name: "地圖圖層", exact: true }).click();
}
const tab = (page, name) =>
  page
    .getByRole("tablist", { name: "資料圖層分類" })
    .getByRole("tab", { name, exact: true });

test("layers only contain annotation and geology tabs while name display belongs to the history context", async ({
  page,
}) => {
  await fixture(page);
  await expect(
    page.getByRole("tablist", { name: "資料圖層分類" }).getByRole("tab"),
  ).toHaveText(["標註", "地質資料"]);
  await expect(
    page
      .locator(".layer-popover")
      .getByRole("checkbox", { name: "顯示所有名稱", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "關閉圖層選單", exact: true }).click();
  const names = page
    .locator(".timeline-context")
    .getByRole("checkbox", { name: "顯示所有名稱", exact: true });
  await names.check();
  await expect(page.locator(".event-name-label")).toHaveCount(1);
  await names.uncheck();
  await expect(page.locator(".event-name-label")).toHaveCount(0);
});

test("geology controls expose switches and official information without opacity or style disclosures", async ({
  page,
}) => {
  await fixture(page);
  await tab(page, "地質資料").click();
  await page
    .getByRole("checkbox", { name: "顯示地質圖圖層", exact: true })
    .check();
  await expect(page.locator(".layer-popover").getByRole("slider")).toHaveCount(
    0,
  );
  await expect(page.locator(".layer-popover details")).toHaveCount(0);
  await expect(
    page
      .getByRole("table", { name: "地質資料圖層", exact: true })
      .getByRole("checkbox"),
  ).toHaveCount(6);
  await expect(
    page.getByRole("link", { name: "地質圖來源", exact: true }),
  ).toHaveAttribute("href", /geomap\.gsmma\.gov\.tw/);
  await expect(
    page.locator('.external-layer-row[data-layer-id="geology"]'),
  ).toContainText("1:50,000");
  await expect(
    page.getByRole("region", { name: "目前視窗地層圖例", exact: true }),
  ).toBeVisible();
});

for (const width of [1280, 390])
  test(`${width}px loaded geology legends allow real wheel scrolling to every lower layer toggle`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await fixture(
      page,
      Array.from({ length: 32 }, (_, index) => ({
        code: String(1100 + index),
        name: `測試地層圖例 ${index + 1}`,
        age: "測試圖例年代",
        imageUrl: "https://geomap.gsmma.gov.tw/legend-test.png",
      })),
    );
    await tab(page, "地質資料").click();
    await page
      .getByRole("checkbox", { name: "顯示地質圖圖層", exact: true })
      .check();
    await expect(page.locator(".geology-legend li")).toHaveCount(32);
    const content = page.locator(".layer-tab-content");
    const metrics = await content.evaluate((node) => ({
      client: node.clientHeight,
      scroll: node.scrollHeight,
      bottom: node.getBoundingClientRect().bottom,
    }));
    console.log("geology scroll metrics", width, metrics);
    expect(metrics.scroll).toBeGreaterThan(metrics.client);
    expect(metrics.bottom).toBeLessThanOrEqual(900);
    const tabsBefore = await page
      .getByRole("tablist", { name: "資料圖層分類" })
      .boundingBox();
    const frame = await content.boundingBox();
    await page.mouse.move(
      frame.x + frame.width - 8,
      frame.y + frame.height / 2,
    );
    await page.mouse.wheel(0, 300);
    await expect
      .poll(() => content.evaluate((node) => node.scrollTop))
      .toBeGreaterThan(0);
    for (const name of [
      "斷層",
      "地層位態與傾角",
      "不連續面位態與傾角",
      "劈理（葉理）位態",
      "等高線",
    ]) {
      const toggle = page.getByRole("checkbox", {
        name: `顯示${name}圖層`,
        exact: true,
      });
      for (let attempt = 0; attempt < 20; attempt++) {
        const [frame, box] = await Promise.all([
          content.boundingBox(),
          toggle.boundingBox(),
        ]);
        if (box.y >= frame.y && box.y + box.height <= frame.y + frame.height)
          break;
        await page.mouse.move(
          frame.x + frame.width - 8,
          frame.y + frame.height / 2,
        );
        await page.mouse.wheel(0, box.y < frame.y ? -120 : 120);
        await page.waitForTimeout(35);
      }
      await expect(toggle).toBeInViewport({ ratio: 1 });
      await toggle.click();
      await expect(toggle).toBeChecked();
      await expect(
        page.getByRole("tablist", { name: "資料圖層分類" }),
      ).toBeInViewport();
    }
    const tabsAfter = await page
      .getByRole("tablist", { name: "資料圖層分類" })
      .boundingBox();
    expect(tabsAfter.y).toBe(tabsBefore.y);
    await page.screenshot({
      path: testInfo.outputPath("geology-scrolled-to-contours.png"),
    });
  });

for (const width of [1280, 390])
  test(`${width}px all primary geology toggles precede expanded source details and stay together`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await fixture(
      page,
      Array.from({ length: 32 }, (_, index) => ({
        code: String(1100 + index),
        name: `測試地層圖例 ${index + 1}`,
        age: "測試圖例年代",
        imageUrl: "https://geomap.gsmma.gov.tw/legend-test.png",
      })),
    );
    await tab(page, "地質資料").click();
    const table = page.getByRole("table", {
      name: "地質資料圖層",
      exact: true,
    });
    await expect(table).toBeVisible();
    await expect(table.getByRole("checkbox")).toHaveCount(6);
    const before = await table.boundingBox();
    await table
      .getByRole("checkbox", { name: "顯示地質圖圖層", exact: true })
      .check();
    await expect(page.locator(".geology-legend li")).toHaveCount(32);
    const after = await table.boundingBox();
    expect(after.y).toBe(before.y);
    expect(after.height).toBe(before.height);
    expect(after.height).toBeLessThanOrEqual(7 * 48);
    for (const name of [
      "斷層",
      "地層位態與傾角",
      "劈理（葉理）位態",
      "等高線",
    ]) {
      await expect(
        table.getByRole("checkbox", { name: `顯示${name}圖層`, exact: true }),
      ).toHaveCount(1);
    }
  });

test("annotation management uses a left checkbox table and keeps names without geometry labels", async ({
  page,
}) => {
  await fixture(page, [], { edit: true });
  await tab(page, "標註").click();
  await page
    .getByRole("checkbox", { name: "顯示標註圖層", exact: true })
    .check();
  await expect(
    page.locator(".annotation-name-label .map-label-link"),
  ).toHaveText(names);
  await page.getByRole("button", { name: "建立標註", exact: true }).click();
  const manager = page.getByRole("complementary", {
    name: "地圖標註管理",
    exact: true,
  });
  await expect(manager).not.toContainText("地圖標註 · 點");
  await expect(
    manager.getByRole("table", { name: "標註管理清單", exact: true }),
  ).toBeVisible();
  const boxes = names.map((name) =>
    manager.getByRole("checkbox", { name: `顯示標註：${name}`, exact: true }),
  );
  const [first, second] = await Promise.all(
    boxes.map((box) => box.boundingBox()),
  );
  expect(Math.abs(first.x - second.x)).toBeLessThan(2);
  await expect(
    manager.getByRole("button", { name: `編輯標註：${names[0]}`, exact: true }),
  ).toBeVisible();
  await manager.getByLabel("匯入 KML 或 KMZ", { exact: true }).setInputFiles({
    name: "names-only.kml",
    mimeType: "application/vnd.google-earth.kml+xml",
    buffer: Buffer.from(
      `<kml xmlns="http://www.opengis.net/kml/2.2"><Document>${["匯入觀測甲", "匯入觀測乙"].map((name) => `<Placemark><name>${name}</name><Point><coordinates>121.41,24.67</coordinates></Point></Placemark>`).join("")}</Document></kml>`,
    ),
  });
  await expect(
    page
      .getByRole("dialog", { name: "儲存地圖標註", exact: true })
      .locator(".import-summary li"),
  ).toHaveText(["匯入觀測甲", "匯入觀測乙"]);
});

test("layer tabs support arrows, Home and End and preserve independent controls", async ({
  page,
}) => {
  await fixture(page);
  await expect(tab(page, "標註")).toHaveAttribute("aria-selected", "true");

  await tab(page, "標註").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(tab(page, "地質資料")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(tab(page, "標註")).toBeFocused();
  await expect(tab(page, "標註")).toHaveAttribute("aria-selected", "true");
  await page
    .getByRole("checkbox", { name: "顯示標註圖層", exact: true })
    .check();
  await page
    .getByRole("checkbox", { name: `顯示標註：${names[0]}`, exact: true })
    .uncheck();
  await expect(page.locator(".annotation-marker")).toHaveCount(1);
  await tab(page, "標註").focus();
  await page.keyboard.press("End");
  await expect(tab(page, "地質資料")).toBeFocused();
  await page
    .getByRole("checkbox", { name: "顯示地質圖圖層", exact: true })
    .check();
  await expect(page.locator(".layer-popover").getByRole("slider")).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("link", { name: "地質圖來源", exact: true }),
  ).toHaveAttribute("href", /geomap\.gsmma\.gov\.tw/);
  await tab(page, "地質資料").focus();
  await page.keyboard.press("Home");
  await expect(tab(page, "標註")).toBeFocused();

  await tab(page, "標註").click();
  await expect(
    page.getByRole("checkbox", { name: `顯示標註：${names[0]}`, exact: true }),
  ).not.toBeChecked();
  await expect(
    page.getByRole("checkbox", { name: "顯示標註圖層", exact: true }),
  ).toBeChecked();
  await tab(page, "地質資料").click();
  await expect(page.locator(".layer-popover details")).toHaveCount(0);
  await expect(
    page.getByRole("checkbox", { name: "顯示地質圖圖層", exact: true }),
  ).toBeChecked();
});

for (const width of [1280, 390])
  for (const mode of ["light", "dark"]) {
    test(`${width}px ${mode} layer tables keep checkboxes left with long annotation names`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
      await fixture(page, [], { edit: true });
      await page.screenshot({ path: testInfo.outputPath("initial.png") });
      await expect(
        page.getByRole("tablist", { name: "資料圖層分類" }),
      ).toBeVisible();
      await expect(
        page.getByRole("checkbox", { name: "顯示地質圖圖層", exact: true }),
      ).not.toBeVisible();
      await tab(page, "標註").click();
      const table = page.getByRole("table", {
        name: "標註顯示清單",
        exact: true,
      });
      await expect(table).toBeVisible();
      const boxes = names.map((name) =>
        table.getByRole("checkbox", { name: `顯示標註：${name}`, exact: true }),
      );
      const [first, second, bounds] = await Promise.all([
        boxes[0].boundingBox(),
        boxes[1].boundingBox(),
        table.boundingBox(),
      ]);
      expect(Math.abs(first.x - second.x)).toBeLessThan(2);
      expect(second.x - bounds.x).toBeLessThan(20);
      await expect(page.locator(".layer-popover")).not.toContainText(
        "專案的點、線、面",
      );
      for (const name of ["標註", "地質資料"]) {
        await tab(page, name).click();
        expect(
          (await tab(page, name).boundingBox()).height,
        ).toBeGreaterThanOrEqual(44);
        const popover = await page.locator(".layer-popover").boundingBox();
        expect(popover.x).toBeGreaterThanOrEqual(0);
        expect(popover.x + popover.width).toBeLessThanOrEqual(width);
        await page.screenshot({ path: testInfo.outputPath(`${name}.png`) });
      }
      await page.getByRole("button", { name: "建立標註", exact: true }).click();
      const manager = page.getByRole("complementary", {
        name: "地圖標註管理",
        exact: true,
      });
      await expect(
        manager.getByRole("table", { name: "標註管理清單", exact: true }),
      ).toBeVisible();
      await expect(manager).not.toContainText("地圖標註 · 點");
      await expect(manager).not.toContainText("點線面是參考圖層");
      await expect(
        manager.getByRole("button", { name: "標點", exact: true }),
      ).toBeVisible();
      await page.screenshot({
        path: testInfo.outputPath("annotation-management.png"),
      });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    });
  }

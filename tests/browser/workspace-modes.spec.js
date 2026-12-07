import { showHistoryEntries } from "./support/records";
import { test, expect } from "@playwright/test";

async function setup(page) {
  const records = ["event", "event", "survey"].map((kind, index) => ({
    id: `mode-${index}`,
    project_id: "mode-project",
    title: `模式紀錄${index + 1}`,
    record_kind: kind,
    occurred_at: `2026-12-0${index + 1}`,
    date_precision: "date",
    category: "other",
    lat: 24.67 + index * 0.001,
    lng: 121.4 + index * 0.001,
    photos: [],
    description: "模式切換保留紀錄內容。",
  }));
  const feature = {
    id: "mode-feature",
    project_id: "mode-project",
    name: "既有標註",
    geometry: { type: "Point", coordinates: [121.4, 24.67] },
    style: {},
    event_id: null,
  };
  await page.route("https://**/*", (route) => route.abort());
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({
      json: {
        items:
          path === "/api/projects"
            ? [
                {
                  id: "mode-project",
                  name: "導覽與新增模式驗收",
                  lat: 24.67,
                  lng: 121.4,
                },
              ]
            : path.endsWith("/events")
              ? records
              : path.endsWith("/features")
                ? [feature]
                : [],
        next: null,
      },
    });
  });
  await page.goto("/#/projects/mode-project");
}
const modes = (page) =>
  page.getByRole("group", { name: "專案模式", exact: true });
const mode = (page, name) =>
  modes(page).getByRole("button", { name, exact: true });
const reader = (page) =>
  page.getByRole("dialog", { name: "事件網頁閱讀區", exact: true });

test("projects begin in guide mode with readable records and layer display but no editing actions", async ({
  page,
}) => {
  await setup(page);
  await expect(modes(page)).toBeVisible();
  await expect(page.locator(".timeline-panel .event-tour")).toBeVisible();
  await expect(page.locator(".map-panel > .event-tour")).toHaveCount(0);
  await expect(mode(page, "導覽模式")).toHaveAttribute("aria-pressed", "true");
  await expect(mode(page, "新增模式")).toHaveAttribute("aria-pressed", "false");
  for (const name of [
    /新增事件/,
    /地圖選點新增/,
    "匯出專案",
    "編輯地區",
    "刪除地區",
    "建立標註",
    /紀錄操作：/,
  ])
    await expect(page.getByRole("button", { name })).toHaveCount(0);
  await expect(page.locator(".timeline-management")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "事件歷程", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "捲動導覽", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "地圖圖層", exact: true }).click();
  await page.getByRole("tab", { name: "標註", exact: true }).click();
  await page
    .getByRole("checkbox", { name: "顯示標註圖層", exact: true })
    .check();
  await expect(page.locator(".annotation-layer")).toHaveCount(1);
});

test("edit mode exposes management, retains annotation rendering and makes record clicks passive", async ({
  page,
}) => {
  await setup(page);
  await mode(page, "新增模式").click();
  await expect(mode(page, "新增模式")).toHaveAttribute("aria-pressed", "true");
  for (const name of [
    "＋ 新增事件",
    "匯出專案",
    "編輯地區",
    "刪除地區",
    "地圖選點新增事件",
    "建立標註",
  ])
    await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
  await expect(page.locator(".timeline-management > summary")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^(事件|調查)歷程$/ }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "捲動導覽", exact: true }),
  ).toHaveCount(0);
  await page.locator('.leaflet-marker-icon[title="事件：模式紀錄1"]').click();
  await expect(reader(page)).toHaveCount(0);
  await expect(
    page.locator('[data-event-id="mode-0"] .event-card'),
  ).toHaveAttribute("aria-current", "step");
  await expect(page.getByRole("button", { name: /^閱讀紀錄：/ })).toHaveCount(
    0,
  );
});

test("returning to guide preserves the project, record classification, dates and layer choices", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await setup(page);
  await page.getByRole("tab", { name: "現地調查", exact: true }).click();
  await page.locator(".timeline-filters > summary").click();
  await page.getByLabel("起日", { exact: true }).fill("2026-12-03");
  await page.getByRole("button", { name: "地圖底圖", exact: true }).click();
  await page.getByRole("radio", { name: "基本地圖", exact: true }).check();
  await page.getByRole("button", { name: "關閉底圖選單", exact: true }).click();
  await mode(page, "新增模式").click();
  await mode(page, "導覽模式").click();
  await showHistoryEntries(page);
  await page.getByRole("button", { name: "調查歷程", exact: true }).click();
  await expect(
    reader(page).getByRole("heading", { name: "模式紀錄3", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "返回導覽", exact: true }).click();
  await expect(reader(page)).toHaveCount(0);
  await expect(page).toHaveURL(/#\/projects\/mode-project$/);
  await expect(
    page.getByRole("tab", { name: "現地調查", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(page.getByLabel("起日", { exact: true })).toHaveValue(
    "2026-12-03",
  );
  await expect(page.locator("#overview-map")).toHaveCount(0);
  await page.getByRole("button", { name: "地圖底圖", exact: true }).click();
  await expect(
    page.getByRole("radio", { name: "基本地圖", exact: true }),
  ).toBeChecked();
});

test("an open form disables both mode switches and retains its draft until cancelled", async ({
  page,
}) => {
  await setup(page);
  await mode(page, "新增模式").click();
  await page.getByRole("button", { name: "＋ 新增事件", exact: true }).click();
  const form = page.locator("dialog[open]");
  await form.getByLabel("事件名稱", { exact: true }).fill("尚未提交的草稿");
  await expect(mode(page, "導覽模式")).toBeDisabled();
  await expect(mode(page, "新增模式")).toBeDisabled();
  await expect(form.getByLabel("事件名稱", { exact: true })).toHaveValue(
    "尚未提交的草稿",
  );
  await form.getByRole("button", { name: "關閉表單", exact: true }).click();
  await expect(mode(page, "導覽模式")).toBeEnabled();
  await mode(page, "導覽模式").click();
  await expect(mode(page, "導覽模式")).toHaveAttribute("aria-pressed", "true");
});

for (const theme of ["light", "dark"])
  test(`390px ${theme} modes occupy one nav row and leave the completed Reader within the viewport`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await setup(page);
    await page.getByLabel("外觀", { exact: true }).selectOption(theme);
    const guide = await mode(page, "導覽模式").boundingBox(),
      edit = await mode(page, "新增模式").boundingBox();
    expect(Math.abs(guide.y - edit.y)).toBeLessThan(1);
    expect(guide.height).toBeGreaterThanOrEqual(44);
    expect(edit.x + edit.width).toBeLessThanOrEqual(390);
    await showHistoryEntries(page);
    await page.getByRole("button", { name: "事件歷程", exact: true }).click();
    await expect(
      reader(page).getByRole("heading", { name: "模式紀錄1", exact: true }),
    ).toBeVisible();
    const bounds = await reader(page).boundingBox();
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(844);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  });

test("mode switching keeps keyboard focus on the chosen mode after a highlighted record", async ({
  page,
}) => {
  await setup(page);
  await mode(page, "新增模式").click();
  await page.locator('.leaflet-marker-icon[title="事件：模式紀錄1"]').click();
  await expect(
    page.locator('[data-event-id="mode-0"] .event-card'),
  ).toHaveAttribute("aria-current", "step");
  const guide = mode(page, "導覽模式");
  await guide.focus();
  await page.keyboard.press("Enter");
  await expect(guide).toHaveAttribute("aria-pressed", "true");
  await expect(guide).toBeFocused();
});

test("name visibility checkbox stays left of its label on one row across desktop, tablet and phone", async ({
  page,
}) => {
  await setup(page);
  await page.getByLabel("外觀", { exact: true }).selectOption("dark");
  await mode(page, "新增模式").click();
  for (const width of [1280, 790, 390]) {
    await page.setViewportSize({ width, height: 1031 });
    const info = page.getByRole("button", { name: /^(時間軸|資料清單)$/ });
    if (await info.isVisible()) await info.click();
    const boxes = await page
      .locator(".timeline-name-control")
      .evaluate((label) => {
        const input = label.querySelector("input").getBoundingClientRect();
        const textNode = Array.from(
          label.querySelector("label").childNodes,
        ).find((node) => node.nodeType === 3 && node.textContent.trim());
        const range = document.createRange();
        range.selectNodeContents(textNode);
        const text = range.getBoundingClientRect(),
          bounds = label.getBoundingClientRect();
        return {
          input: {
            x: input.x,
            y: input.y,
            width: input.width,
            height: input.height,
          },
          text: {
            x: text.x,
            y: text.y,
            width: text.width,
            height: text.height,
          },
          left: bounds.left,
        };
      });
    expect(boxes.input.width).toBeLessThanOrEqual(24);
    expect(boxes.input.x - boxes.left).toBeLessThanOrEqual(1);
    expect(boxes.text.x).toBeGreaterThanOrEqual(
      boxes.input.x + boxes.input.width + 4,
    );
    expect(
      Math.abs(
        boxes.text.y +
          boxes.text.height / 2 -
          boxes.input.y -
          boxes.input.height / 2,
      ),
    ).toBeLessThan(3);
  }
});

test("record name visibility uses a real two-column table", async ({
  page,
}) => {
  await setup(page);
  const table = page.getByRole("table", {
    name: "紀錄名稱顯示設定",
    exact: true,
  });
  await expect(table).toBeVisible();
  await expect(table.getByRole("row")).toHaveCount(1);
  await expect(table.getByRole("cell")).toHaveCount(2);
  await expect(
    table
      .getByRole("cell")
      .first()
      .getByRole("checkbox", { name: "顯示所有名稱", exact: true }),
  ).toBeVisible();
  await expect(table.getByRole("cell").last()).toHaveText("顯示所有紀錄名稱");
});

test("canonical cascade makes active modes, selected categories and primary actions visibly distinct in both themes", async ({
  page,
}) => {
  await setup(page);
  for (const [theme, accent] of [
    ["light", "rgb(25, 103, 210)"],
    ["dark", "rgb(138, 180, 248)"],
  ]) {
    await page.getByLabel("外觀", { exact: true }).selectOption(theme);
    await modes(page).evaluate((group) =>
      Promise.all(
        Array.from(group.querySelectorAll("button"))
          .flatMap((button) => button.getAnimations())
          .map((animation) => animation.finished),
      ),
    );
    const colors = await modes(page).evaluate((group) => {
      const current = getComputedStyle(
        group.querySelector('[aria-pressed="true"]'),
      );
      const other = getComputedStyle(
        group.querySelector('[aria-pressed="false"]'),
      );
      const values = (color) =>
        color
          .match(/[\d.]+/g)
          .slice(0, 3)
          .map(Number)
          .map((value) => value / 255)
          .map((value) =>
            value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
          );
      const luminance = (color) => {
        const [r, g, b] = values(color);
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const a = luminance(current.backgroundColor),
        b = luminance(current.color);
      return {
        active: current.backgroundColor,
        inactive: other.backgroundColor,
        weight: current.fontWeight,
        contrast: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
      };
    });
    expect.soft(colors.active).not.toBe(colors.inactive);
    expect.soft(Number(colors.weight)).toBeGreaterThanOrEqual(600);
    expect.soft(colors.contrast).toBeGreaterThanOrEqual(4.5);
    const selected = page.getByRole("tab", { name: "事件時間軸", exact: true });
    const unselected = page.getByRole("tab", { name: "現地調查", exact: true });
    expect
      .soft(
        await selected.evaluate(
          (node) => getComputedStyle(node).backgroundColor,
        ),
      )
      .not.toBe(
        await unselected.evaluate(
          (node) => getComputedStyle(node).backgroundColor,
        ),
      );
    await expect.soft(selected).toHaveCSS("border-left-color", accent);
    await mode(page, "新增模式").click();
    await expect
      .soft(page.getByRole("button", { name: "＋ 新增事件", exact: true }))
      .toHaveCSS("background-color", accent);
    await mode(page, "導覽模式").click();
  }
});

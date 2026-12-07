import { enterEditMode, showHistoryEntries } from "./support/records";
import { test, expect } from "@playwright/test";

async function setup(page, kinds = Array(12).fill("event")) {
  const labels = {
    event: "現地履歷",
    survey: "現地調查",
    simulation: "模擬與分析",
    research: "研判成果",
  };
  const records = kinds.map((kind, i) => ({
    id: `rail-${i}`,
    project_id: "rail",
    title: `${labels[kind]} ${i + 1}`,
    record_kind: kind,
    category: "other",
    occurred_at: `2026-11-${String(i + 1).padStart(2, "0")}`,
    date_precision: "date",
    description: "完整保存可供後續判讀的調查描述。",
    photos: [],
    lat: 24.67 + i * 0.002,
    lng: 121.4 + i * 0.002,
  }));
  await page.route("https://**/*", (route) => route.abort());
  await page.route("**/api/**", (route) =>
    route.fulfill({
      json: {
        items:
          new URL(route.request().url()).pathname === "/api/projects"
            ? [{ id: "rail", name: "水平歷程驗收", lat: 24.67, lng: 121.4 }]
            : route.request().url().includes("/events")
              ? records
              : [],
        next: null,
      },
    }),
  );
  await page.goto("/#/projects/rail");
}
const rail = (page) =>
  page.getByRole("region", { name: "歷程時間軸", exact: true });
const reader = (page) =>
  page.getByRole("dialog", { name: "事件網頁閱讀區", exact: true });

test("history rail is horizontal, scrollbar-free and genuinely pages with controls and keyboard while browse cards stay passive", async ({
  page,
}) => {
  await setup(page);
  await expect(rail(page)).toBeVisible();
  const track = rail(page).locator(".history-track");
  const dimensions = await track.evaluate((node) => ({
    width: node.clientWidth,
    content: node.scrollWidth,
    scrollbar: getComputedStyle(node).scrollbarWidth,
  }));
  expect(dimensions.content).toBeGreaterThan(dimensions.width);
  expect(dimensions.scrollbar).toBe("none");
  const cards = rail(page).locator(".event-card"),
    first = await cards.first().boundingBox(),
    last = await cards.last().boundingBox();
  expect(Math.abs(first.y - last.y)).toBeLessThan(2);
  expect((await rail(page).boundingBox()).height).toBeLessThanOrEqual(132);
  await cards.first().click();
  await expect(reader(page)).toHaveCount(0);
  await expect(
    rail(page).getByRole("button", { name: /^閱讀紀錄/ }),
  ).toHaveCount(0);
  await rail(page)
    .getByRole("button", { name: "下一段履歷", exact: true })
    .click();
  await expect
    .poll(() => track.evaluate((node) => node.scrollLeft))
    .toBeGreaterThan(0);
  await track.focus();
  await page.keyboard.press("Home");
  await expect.poll(() => track.evaluate((node) => node.scrollLeft)).toBe(0);
  await page.keyboard.press("End");
  await expect
    .poll(() => track.evaluate((node) => node.scrollLeft))
    .toBeGreaterThan(dimensions.width);
  await expect(page.locator(".timeline-panel .event-card")).toHaveCount(0);
  await enterEditMode(page);
  await expect(
    page
      .getByRole("group", { name: "專案管理", exact: true })
      .getByRole("button"),
  ).toHaveCount(3);
});

test("reading keeps the rail under the map and its explicit date controls navigate within the current history", async ({
  page,
}) => {
  await setup(page);
  await showHistoryEntries(page);
  await page.getByRole("button", { name: "事件歷程", exact: true }).click();
  await expect(reader(page)).toBeVisible();
  await expect(rail(page)).toBeVisible();
  const target = rail(page).getByRole("button", {
    name: "閱讀紀錄：現地履歷 12",
    exact: true,
  });
  await target.focus();
  await page.keyboard.press("Enter");
  await expect(
    reader(page).getByRole("heading", { name: "現地履歷 12", exact: true }),
  ).toBeVisible();
  await expect(
    rail(page).locator('[data-event-id="rail-11"] .event-card'),
  ).toHaveAttribute("aria-current", "step");
  await expect(target).toBeFocused();
  await expect(
    page
      .getByRole("tablist", { name: "資料分類", exact: true })
      .getByRole("tab"),
  ).toHaveCount(1);
});

for (const width of [1280, 390])
  for (const theme of ["light", "dark"]) {
    test(`${width}px ${theme} rail and Reader remain inside the viewport with reachable map controls`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await setup(page);
      await page.getByLabel("外觀", { exact: true }).selectOption(theme);
      await showHistoryEntries(page);
      await page.getByRole("button", { name: "事件歷程", exact: true }).click();
      await expect(reader(page)).toBeVisible();
      await expect(
        reader(page).getByRole("heading", { name: "現地履歷 1", exact: true }),
      ).toBeVisible();
      await expect(reader(page)).toHaveAttribute("aria-busy", "false");
      await expect(reader(page).locator(".reader-description")).toHaveCSS(
        "font-size",
        width === 390 ? "17px" : "18px",
      );
      await expect(reader(page).locator(".reader-description")).toHaveCSS(
        "font-weight",
        "500",
      );
      await expect(rail(page)).toBeVisible();
      const bounds = await reader(page).boundingBox(),
        map = await page.locator("#map").boundingBox();
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(
        width === 390 ? 844 : 900,
      );
      expect(map.height).toBeGreaterThanOrEqual(140);
      if (width === 390) {
        const north = await page
          .getByLabel("指北針", { exact: true })
          .boundingBox();
        const zoom = await page
          .getByRole("button", { name: "Zoom in", exact: true })
          .boundingBox();
        expect(
          north.y + north.height,
          "north must be fully visible above the zoom controls",
        ).toBeLessThanOrEqual(zoom.y);
        const workspace = await page
          .locator(".project-workspace")
          .boundingBox();
        expect(workspace.y + workspace.height).toBeLessThanOrEqual(844);
        expect(bounds.height).toBeGreaterThanOrEqual(280);
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      for (const control of [
        page.getByLabel("指北針", { exact: true }),
        page.getByRole("button", { name: "Zoom in", exact: true }),
      ]) {
        await expect
          .poll(() =>
            control.evaluate((node) => {
              const b = node.getBoundingClientRect();
              return node.contains(
                document.elementFromPoint(
                  b.x + b.width / 2,
                  b.y + b.height / 2,
                ),
              );
            }),
          )
          .toBe(true);
      }
      await expect(
        page.getByRole("button", { name: "建立標註", exact: true }),
      ).toHaveCount(0);
      await page.screenshot({
        path: testInfo.outputPath(`history-${width}-${theme}.png`),
      });
    });
  }

test("investigation history reads through all three stages and the rail can revisit a stage without header filters", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await setup(page, ["research", "survey", "simulation", "survey"]);
  await showHistoryEntries(page);
  await page.getByRole("button", { name: "調查歷程", exact: true }).click();
  for (const [index, title] of [
    "現地調查 2",
    "現地調查 4",
    "模擬與分析 3",
    "研判成果 1",
  ].entries()) {
    if (index)
      await reader(page)
        .getByRole("button", { name: "下一筆事件", exact: true })
        .click();
    await expect(
      reader(page).getByRole("heading", { name: title, exact: true }),
    ).toBeVisible();
    await expect(
      reader(page).getByText(`第 ${index + 1} / 4 筆`, { exact: true }),
    ).toBeVisible();
  }
  await expect(rail(page).locator(".event-card")).toHaveCount(4);
  await rail(page)
    .getByRole("button", { name: "閱讀紀錄：現地調查 2", exact: true })
    .click();
  await expect(
    reader(page).getByRole("heading", { name: "現地調查 2", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("tab", { name: "事件時間軸", exact: true }),
  ).toHaveCount(0);
});

test("selected history has a clear accent border, background and visible selection label in both themes", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await setup(page);
  await showHistoryEntries(page);
  await page.getByRole("button", { name: "事件歷程", exact: true }).click();
  await expect(
    reader(page).getByRole("heading", { name: "現地履歷 1", exact: true }),
  ).toBeVisible();
  const jump = rail(page).getByRole("button", {
    name: "閱讀紀錄：現地履歷 12",
    exact: true,
  });
  await jump.focus();
  await page.keyboard.press("Enter");
  await expect(
    reader(page).getByRole("heading", { name: "現地履歷 12", exact: true }),
  ).toBeVisible();
  const selected = rail(page).getByRole("article", {
    name: "現地履歷 12",
    exact: true,
  });
  for (const [theme, accent] of [
    ["light", "rgb(25, 103, 210)"],
    ["dark", "rgb(138, 180, 248)"],
  ]) {
    await page.getByLabel("外觀", { exact: true }).selectOption(theme);
    await expect(selected).toHaveCSS("border-left-width", "2px");
    await expect(selected).toHaveCSS("border-left-color", accent);
    const label = selected.getByText("目前選取", { exact: true });
    await expect(label).toBeVisible();
    await expect(label).toHaveCSS("background-color", accent);
    const normal = await rail(page)
      .getByRole("article", { name: "現地履歷 1", exact: true })
      .evaluate((node) => getComputedStyle(node).backgroundColor);
    expect(
      await selected.evaluate((node) => getComputedStyle(node).backgroundColor),
    ).not.toBe(normal);
    const bounds = await selected.boundingBox(),
      track = await rail(page).locator(".history-track").boundingBox();
    expect(bounds.x).toBeGreaterThanOrEqual(track.x);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(
      track.x + track.width + 1,
    );
    await expect(jump).toHaveAttribute("tabindex", "0");
  }
});

test("a trusted mouse click on a partially clipped history date survives focus and commits that record", async ({
  page,
}) => {
  await page.setViewportSize({ width: 790, height: 1031 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await setup(page);
  await showHistoryEntries(page);
  await page.getByRole("button", { name: "事件歷程", exact: true }).click();
  await expect(
    reader(page).getByRole("heading", { name: "現地履歷 1", exact: true }),
  ).toBeVisible();
  const track = rail(page).locator(".history-track");
  const target = rail(page).getByRole("button", {
    name: "閱讀紀錄：現地履歷 2",
    exact: true,
  });
  const clip = await track.boundingBox(),
    box = await target.boundingBox();
  expect(box.x).toBeLessThan(clip.x + clip.width);
  expect(box.x + box.width).toBeGreaterThan(clip.x + clip.width);
  const before = await track.evaluate((node) => node.scrollLeft);
  // Mouse input must hit the visible part; Locator.click may scroll first.
  await page.mouse.move(
    Math.min(box.x + box.width / 2, clip.x + clip.width - 8),
    box.y + box.height / 2,
  );
  await page.mouse.down();
  const during = await track.evaluate((node) => node.scrollLeft);
  await page.mouse.up();
  expect(during, "pointer focus must not move the date before mouseup").toBe(
    before,
  );
  await expect(
    reader(page).getByRole("heading", { name: "現地履歷 2", exact: true }),
  ).toBeVisible();
  await expect(
    rail(page).getByRole("article", { name: "現地履歷 2", exact: true }),
  ).toHaveAttribute("aria-current", "step");
});

test("history gets taller without widening its cards and uses a restrained readable type scale", async ({
  page,
}) => {
  await setup(page);
  const row = rail(page),
    card = row.locator(".event-card").first();
  const frame = await row.boundingBox(),
    bounds = await card.boundingBox();
  // Preserve the pre-H10 maximum; the canonical cascade may narrow the map.
  expect(bounds.width).toBeLessThanOrEqual(270.33);
  const track = await row.locator(".history-track").boundingBox();
  const third = await row.locator(".event-card").nth(2).boundingBox();
  const fourth = await row.locator(".event-card").nth(3).boundingBox();
  expect(third.x + third.width).toBeLessThanOrEqual(track.x + track.width + 1);
  expect(fourth.x).toBeGreaterThanOrEqual(track.x + track.width);
  expect(frame.height).toBeGreaterThanOrEqual(124);
  expect(frame.height).toBeLessThanOrEqual(132);
  expect(bounds.height).toBeGreaterThanOrEqual(112);
  await expect(card.locator("time")).toHaveCSS("font-size", "14px");
  await expect(card.locator(".event-type-badge")).toHaveCSS(
    "font-size",
    "14px",
  );
  await expect(card.locator("h3")).toHaveCSS("font-size", "16px");
  await expect(card.locator("h3")).toHaveCSS("font-weight", "600");
});

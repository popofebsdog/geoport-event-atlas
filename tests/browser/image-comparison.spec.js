import { readRecord } from "./support/records";
import { test, expect } from "@playwright/test";
import { API_BASE, UI_ORIGIN } from "./support/api.js";
import { readFile } from "node:fs/promises";
const headers = {
  Origin: UI_ORIGIN,
  Authorization: "Bearer local-development-only-not-for-production",
};
const photos = await Promise.all(
  ["left", "right"].map(
    async (side) =>
      "data:image/png;base64," +
      (
        await readFile(
          new URL(`../fixtures/comparison-${side}.png`, import.meta.url),
        )
      ).toString("base64"),
  ),
);
async function seed(request, count = 2) {
  const project = await request
    .post(API_BASE + "/api/projects", {
      headers,
      data: { name: "比較照片狀態", lat: 24.67, lng: 121.4 },
    })
    .then((response) => response.json());
  const events = [];
  for (let index = 0; index < count; index++) {
    const response = await request.post(
      `${API_BASE}/api/projects/${project.id}/events`,
      {
        headers,
        data: {
          title: index ? "現調影像" : "事件影像",
          description: "比較範例",
          record_kind: index ? "survey" : "event",
          date_precision: "date",
          occurred_at: "2026-12-03",
          photos: [photos[index % 2]],
        },
      },
    );
    expect(response.status()).toBe(201);
    events.push(await response.json());
  }
  return { project, events };
}
async function open(page, project, { beforeCompare } = {}) {
  await page.route("**/tile.openstreetmap.org/**", (route) => route.abort());
  await page.route("**/services.arcgisonline.com/**", (route) => route.abort());
  await page.goto(`/#/projects/${project.id}`);
  await readRecord(page, "事件影像");
  const reader = page.getByRole("dialog", { name: "事件網頁閱讀區" });
  await beforeCompare?.(reader);
  await reader.getByRole("button", { name: "照片比較", exact: true }).click();
  return reader.getByRole("region", { name: "影像滑桿比較", exact: true });
}
async function remove(project) {
  await fetch(`${API_BASE}/api/projects/${project.id}`, {
    method: "DELETE",
    headers,
  });
}

test("comparison catalogs project photos across record kinds, reports failed media and retries original bytes", async ({
  page,
  request,
}) => {
  const { project, events } = await seed(request);
  const right = events[1].photos[0],
    path = `**/api/photos/${right}`;
  try {
    await page.route(path, (route) => route.abort());
    const compare = await open(page, project);
    await expect(
      compare.getByLabel("左側影像", { exact: true }).locator("option"),
    ).toHaveCount(2);
    await expect(compare.getByLabel("右側影像", { exact: true })).toHaveValue(
      right,
    );
    await expect(
      compare.getByText("右側影像載入失敗", { exact: true }),
    ).toBeVisible();
    await expect(compare.getByAltText("比較左圖")).toBeVisible();
    expect(
      await compare
        .getByAltText("比較左圖")
        .evaluate((image) => image.naturalWidth),
    ).toBeGreaterThan(0);
    await page.unroute(path);
    await compare
      .getByRole("button", { name: "重新載入影像", exact: true })
      .click();
    await expect(
      compare.getByText("右側影像載入失敗", { exact: true }),
    ).toHaveCount(0);
    await expect
      .poll(() =>
        compare
          .getByAltText("比較右圖")
          .evaluate((image) => image.naturalWidth),
      )
      .toBeGreaterThan(0);
    await expect(
      compare
        .getByLabel("右側影像", { exact: true })
        .locator(`option[value="${right}"]`),
    ).toContainText("現調影像");
    await expect(compare.getByText(/未經地理配準/)).toBeVisible();
    const leftImage = compare.getByAltText("比較左圖"),
      rightImage = compare.getByAltText("比較右圖");
    expect(
      await leftImage.evaluate(
        (image) => image.naturalWidth / image.naturalHeight,
      ),
    ).not.toBe(
      await rightImage.evaluate(
        (image) => image.naturalWidth / image.naturalHeight,
      ),
    );
    expect(
      Math.abs(
        (await leftImage.boundingBox()).width -
          (await rightImage.boundingBox()).width,
      ),
    ).toBeLessThan(2);
    await page.getByLabel("外觀", { exact: true }).selectOption("light");
    const slider = compare.getByRole("slider", {
        name: "影像比較分隔位置",
        exact: true,
      }),
      canvas = compare.locator(".comparison-canvas"),
      bounds = await canvas.boundingBox();
    await page.mouse.move(
      bounds.x + bounds.width / 2,
      bounds.y + bounds.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      bounds.x + bounds.width * 0.75,
      bounds.y + bounds.height / 2,
    );
    await page.mouse.up();
    await expect(slider).toHaveValue("75");
    await page.screenshot({ path: ".local/comparison-desktop.png" });
    await page.getByLabel("外觀", { exact: true }).selectOption("dark");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(
      await leftImage.evaluate((image) => getComputedStyle(image).filter),
    ).toBe("none");
    await page.screenshot({ path: ".local/comparison-desktop-dark.png" });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(compare).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await compare.getByText("手動對齊右圖", { exact: true }).click();
    for (const label of [
      "左側影像",
      "右側影像",
      "右圖縮放",
      "右圖水平位移（%）",
      "右圖垂直位移（%）",
    ])
      expect(
        (await compare.getByLabel(label, { exact: true }).boundingBox()).height,
      ).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: ".local/comparison-mobile.png" });
    await compare.getByLabel("右圖縮放", { exact: true }).fill("1.25");
    await expect(compare.getByLabel("右圖縮放", { exact: true })).toHaveValue(
      "1.25",
    );
    await compare
      .getByRole("button", { name: "復原對齊", exact: true })
      .click();
    await expect(compare.getByLabel("右圖縮放", { exact: true })).toHaveValue(
      "1",
    );
    await page.screenshot({ path: ".local/comparison-mobile-controls.png" });
  } finally {
    await remove(project);
  }
});

test("comparison with only one project photo gives an explicit next step instead of an empty canvas", async ({
  page,
  request,
}) => {
  const { project } = await seed(request, 1);
  try {
    const compare = await open(page, project);
    await expect(
      compare.getByText("至少需要兩張專案照片才能比較", { exact: true }),
    ).toBeVisible();
    await expect(compare.getByText(/新增照片/)).toBeVisible();
    await expect(compare.getByRole("slider")).toHaveCount(0);
  } finally {
    await remove(project);
  }
});

test("comparison changing one photo resets alignment and keeps the unchanged side ready", async ({
  page,
  request,
}) => {
  const { project, events } = await seed(request, 3);
  try {
    const compare = await open(page, project);
    await expect(compare.getByAltText("比較左圖")).toBeVisible();
    await expect(
      compare.getByText("正在載入比較影像…", { exact: true }),
    ).toHaveCount(0);
    const left = await compare
        .getByLabel("左側影像", { exact: true })
        .inputValue(),
      right = await compare
        .getByLabel("右側影像", { exact: true })
        .inputValue();
    const replacement = events
      .flatMap((event) => event.photos)
      .find((id) => id !== left && id !== right);
    await compare.getByText("手動對齊右圖", { exact: true }).click();
    await compare.getByLabel("右圖縮放", { exact: true }).fill("1.5");
    await compare
      .getByLabel("右側影像", { exact: true })
      .selectOption(replacement);
    await expect(compare.getByLabel("右圖縮放", { exact: true })).toHaveValue(
      "1",
    );
    await expect(
      compare.getByText("正在載入比較影像…", { exact: true }),
    ).toHaveCount(0);
    expect(
      await compare
        .getByAltText("比較左圖")
        .evaluate((image) => image.naturalWidth),
    ).toBeGreaterThan(0);
    await compare.getByLabel("右圖縮放", { exact: true }).fill("");
    await compare.getByLabel("右圖水平位移（%）", { exact: true }).fill("1000");
    await compare.getByLabel("右圖垂直位移（%）", { exact: true }).focus();
    await expect(compare.getByLabel("右圖縮放", { exact: true })).toHaveValue(
      "1",
    );
    await expect(
      compare.getByLabel("右圖水平位移（%）", { exact: true }),
    ).toHaveValue("100");
  } finally {
    await remove(project);
  }
});

test("comparison retry does not retain an unrelated error from the reader photo tab", async ({
  page,
  request,
}) => {
  const { project, events } = await seed(request),
    path = `**/api/photos/${events[0].photos[0]}`;
  try {
    await page.route(path, (route) => route.abort());
    const compare = await open(page, project, {
      beforeCompare: async (reader) => {
        await expect(
          reader.getByText("照片載入失敗，請稍後重試。", { exact: true }),
        ).toBeVisible();
      },
    });
    await expect(
      compare.getByText("左側影像載入失敗", { exact: true }),
    ).toBeVisible();
    await page.unroute(path);
    await compare
      .getByRole("button", { name: "重新載入影像", exact: true })
      .click();
    await expect(
      compare.getByText("左側影像載入失敗", { exact: true }),
    ).toHaveCount(0);
    await expect
      .poll(() =>
        compare
          .getByAltText("比較左圖")
          .evaluate((image) => image.naturalWidth),
      )
      .toBeGreaterThan(0);
    await expect(
      page.getByText("照片載入失敗，請稍後重試。", { exact: true }),
    ).toHaveCount(0);
  } finally {
    await remove(project);
  }
});

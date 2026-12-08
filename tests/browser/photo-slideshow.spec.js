import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { API_BASE, UI_ORIGIN } from "./support/api";
import { readRecord } from "./support/records";

const headers = {
  Origin: UI_ORIGIN,
  Authorization: "Bearer local-development-only-not-for-production",
};
const images = await Promise.all(
  ["comparison-left.png", "comparison-right.png"].map((name) =>
    readFile(new URL(`../fixtures/${name}`, import.meta.url)),
  ),
);
const photos = images.map(
  (bytes) => `data:image/png;base64,${bytes.toString("base64")}`,
);

const gif = "data:image/gif;base64," + (await readFile(new URL("../fixtures/two-frame.gif", import.meta.url))).toString("base64");

const photoTest = test.extend({
  photoRecords: async ({ request }, use) => {
    const created = await request.post(`${API_BASE}/api/projects`, {
      headers,
      data: { name: "單張照片閱讀驗收", lat: 24.67, lng: 121.4 },
    });
    expect(created.status()).toBe(201);
    const project = await created.json();
    try {
      const records = [];
      for (const [title, day, assets] of [
        ["三張現場照片", "01", [photos[0], photos[1], photos[0], gif]],
        ["單張後續照片", "02", [photos[1]]],
      ]) {
        const saved = await request.post(
          `${API_BASE}/api/projects/${project.id}/events`,
          {
            headers,
            data: {
              title,
              description: "現場照片閱讀。".repeat(80),
              source: "現場紀錄來源",
              record_kind: "event",
              occurred_at: `2026-12-${day}`,
              date_precision: "date",
              photos: assets,
            },
          },
        );
        expect(saved.status()).toBe(201);
        records.push(await saved.json());
      }
      await use({ project, records });
    } finally {
      await request.delete(`${API_BASE}/api/projects/${project.id}`, {
        headers,
      });
    }
  },
});

photoTest(
  "ordinary photos use one stage with bounded buttons, count and local arrow keys",
  async ({ page, photoRecords: { project, records } }) => {
    await page.route("**/tile.openstreetmap.org/**", (route) => route.abort());
    await page.route("**/services.arcgisonline.com/**", (route) =>
      route.abort(),
    );
    await page.goto(`/#/projects/${project.id}`);
    const reader = await readRecord(page, "三張現場照片");
    const slides = reader.getByRole("region", {
      name: "照片幻燈片",
      exact: true,
    });
    await expect(slides).toBeVisible();
    const previous = slides.getByRole("button", {
      name: "上一張照片",
      exact: true,
    });
    const next = slides.getByRole("button", {
      name: "下一張照片",
      exact: true,
    });
    await expect(slides.locator("img")).toHaveCount(1);
    await expect(
      slides.getByAltText("三張現場照片・照片 1", { exact: true }),
    ).toHaveAttribute("src", new RegExp(records[0].photos[0]));
    await expect(
      slides.getByText("第 1 / 3 張", { exact: true }),
    ).toBeVisible();
    await expect(previous).toBeDisabled();
    await next.click();
    await expect(
      slides.getByAltText("三張現場照片・照片 2", { exact: true }),
    ).toHaveAttribute("src", new RegExp(records[0].photos[1]));
    await expect(
      slides.getByText("第 2 / 3 張", { exact: true }),
    ).toBeVisible();
    await slides.focus();
    await page.keyboard.press("ArrowRight");
    await expect(
      slides.getByAltText("三張現場照片・照片 3", { exact: true }),
    ).toBeVisible();
    await expect(next).toBeDisabled();
    await page.keyboard.press("ArrowRight");
    await expect(
      slides.getByText("第 3 / 3 張", { exact: true }),
    ).toBeVisible();
    await page.keyboard.press("ArrowLeft");
    await expect(
      slides.getByText("第 2 / 3 張", { exact: true }),
    ).toBeVisible();
    await expect(reader.locator("header h2")).toHaveText("三張現場照片");
    expect(
      await slides.evaluate((node) => node.scrollWidth <= node.clientWidth),
    ).toBe(true);
    await reader.locator(".reader-event-info summary").click();
    for (const selector of [".reader-description", ".reader-source"]) {
      const style = await reader.locator(selector).evaluate((node) => {
        const style = getComputedStyle(node);
        return {
          size: style.fontSize,
          weight: style.fontWeight,
          lineHeight: style.lineHeight,
        };
      });
      expect(style).toEqual({
        size: "18px",
        weight: "500",
        lineHeight: "32.4px",
      });
    }
  },
);

photoTest(
  "photo position survives a tab change, resets for another record, and stale photo errors cannot replace the current photo",
  async ({ page, photoRecords: { project, records } }) => {
    await page.route("**/tile.openstreetmap.org/**", (route) => route.abort());
    await page.route("**/services.arcgisonline.com/**", (route) =>
      route.abort(),
    );
    const pending = [];
    await page.route(`**/api/photos/${records[0].photos[0]}`, (route) => {
      pending.push(route);
    });
    await page.goto(`/#/projects/${project.id}`);
    const reader = await readRecord(page, "三張現場照片");
    const slides = reader.getByRole("region", {
      name: "照片幻燈片",
      exact: true,
    });
    await expect(slides).toBeVisible();
    await expect.poll(() => pending.length).toBeGreaterThan(0);
    await slides
      .getByRole("button", { name: "下一張照片", exact: true })
      .click();
    const current = slides.getByAltText("三張現場照片・照片 2", {
      exact: true,
    });
    await expect
      .poll(() =>
        current.evaluate((node) => node.complete && node.naturalWidth > 0),
      )
      .toBe(true);
    const failed = page.waitForEvent("requestfailed", (request) =>
      request.url().endsWith(`/api/photos/${records[0].photos[0]}`),
    );
    await pending.shift().abort();
    await failed;
    await page.evaluate(() => new Promise(requestAnimationFrame));
    await expect(reader.getByRole("alert")).toHaveCount(0);
    await expect(current).toBeVisible();
    await expect(reader.getByRole("button", { name: "照片比較", exact: true })).toHaveCount(0);
    await reader.getByRole("button", { name: "GIF動畫（1）", exact: true }).click();
    await expect(reader.getByAltText("三張現場照片・GIF動畫 1", {exact:true})).toBeVisible();
    await reader
      .getByRole("button", { name: "照片（3）", exact: true })
      .click();
    await expect(
      slides.getByText("第 2 / 3 張", { exact: true }),
    ).toBeVisible();
    await readRecord(page, "單張後續照片");
    await expect(
      reader.getByAltText("單張後續照片・照片 1", { exact: true }),
    ).toBeVisible();
    await page.unroute(`**/api/photos/${records[0].photos[0]}`);
    await readRecord(page, "三張現場照片");
    await expect(
      slides.getByText("第 1 / 3 張", { exact: true }),
    ).toBeVisible();
    await expect(reader.getByRole("alert")).toHaveCount(0);
  },
);

async function swipe(page, target, deltaX, deltaY) {
  const box = await target.boundingBox();
  const x = box.x + box.width / 2 - deltaX / 2;
  const y = box.y + box.height / 2 - deltaY / 2;
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
    });
    for (let step = 1; step <= 6; step++)
      await session.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [
          { x: x + (deltaX * step) / 6, y: y + (deltaY * step) / 6 },
        ],
      });
    await session.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  } finally {
    await session.detach();
  }
}

photoTest.describe("mobile slideshow", () => {
  photoTest.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  photoTest(
    "trusted horizontal touch changes one photo while vertical gestures do not and no horizontal scrollbar is needed",
    async ({ page, photoRecords: { project } }) => {
      await page.route("**/tile.openstreetmap.org/**", (route) =>
        route.abort(),
      );
      await page.route("**/services.arcgisonline.com/**", (route) =>
        route.abort(),
      );
      await page.goto(`/#/projects/${project.id}`);
      const reader = await readRecord(page, "三張現場照片");
      const slides = reader.getByRole("region", {
        name: "照片幻燈片",
        exact: true,
      });
      await expect(slides).toBeVisible();
      const stage = slides.locator(".photo-stage");
      await swipe(page, stage, -100, 0);
      await expect(
        slides.getByText("第 2 / 3 張", { exact: true }),
      ).toBeVisible();
      await swipe(page, stage, 0, -30);
      await expect(
        slides.getByText("第 2 / 3 張", { exact: true }),
      ).toBeVisible();
      await swipe(page, stage, 100, 0);
      await expect(
        slides.getByText("第 1 / 3 張", { exact: true }),
      ).toBeVisible();
      if (
        await slides.evaluate((node) => node.scrollHeight > node.clientHeight)
      ) {
        await swipe(page, slides, 0, -40);
        await expect
          .poll(() => slides.evaluate((node) => node.scrollTop))
          .toBeGreaterThan(0);
      }
      expect(
        await slides.evaluate((node) => node.scrollWidth <= node.clientWidth),
      ).toBe(true);
      expect(
        await stage.evaluate((node) => getComputedStyle(node).overflowX),
      ).toBe("hidden");
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      for (const label of ["上一張照片", "下一張照片"]) {
        const button = slides.getByRole("button", { name: label, exact: true });
        expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
        await expect(button).toBeInViewport({ ratio: 1 });
        await expect
          .poll(() =>
            button.evaluate((node) => {
              const bounds = node.getBoundingClientRect();
              return node.contains(
                document.elementFromPoint(
                  bounds.x + bounds.width / 2,
                  bounds.y + bounds.height / 2,
                ),
              );
            }),
          )
          .toBe(true);
      }
      await slides
        .getByRole("button", { name: "下一張照片", exact: true })
        .tap();
      await expect(
        slides.getByText("第 2 / 3 張", { exact: true }),
      ).toBeVisible();
      await slides
        .getByRole("button", { name: "上一張照片", exact: true })
        .tap();
      await expect(
        slides.getByText("第 1 / 3 張", { exact: true }),
      ).toBeVisible();
      await page.screenshot({
        path: "docs/images/horizontal-history-qa/final-mobile-photo-controls.png",
      });
      await reader.locator(".reader-event-info summary").click();
      const description = reader.locator(".reader-event-info");
      expect(
        await description.evaluate(
          (node) => node.scrollHeight > node.clientHeight,
        ),
      ).toBe(true);
      await swipe(page, description, 0, -40);
      await expect
        .poll(() => description.evaluate((node) => node.scrollTop))
        .toBeGreaterThan(0);
      await expect(
        slides.getByText("第 1 / 3 張", { exact: true }),
      ).toBeVisible();
    },
  );
});

photoTest(
  "only the user description and source use the larger reading typography",
  async ({ page, photoRecords: { project } }) => {
    await page.route("**/tile.openstreetmap.org/**", (route) => route.abort());
    await page.route("**/services.arcgisonline.com/**", (route) =>
      route.abort(),
    );
    await page.goto(`/#/projects/${project.id}`);
    const reader = await readRecord(page, "三張現場照片");
    await reader.locator(".reader-event-info summary").click();
    for (const selector of [".reader-description", ".reader-source"]) {
      await expect(reader.locator(selector)).toHaveCSS("font-size", "18px");
      await expect(reader.locator(selector)).toHaveCSS("font-weight", "500");
      await expect(reader.locator(selector)).toHaveCSS("line-height", "32.4px");
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(reader.locator(".reader-description")).toHaveCSS(
      "font-size",
      "17px",
    );
    await expect(reader.locator(".reader-source")).toHaveCSS(
      "font-size",
      "17px",
    );
  },
);

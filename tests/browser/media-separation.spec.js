import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { API_BASE, UI_ORIGIN } from "./support/api";
import { readRecord } from "./support/records";
const headers = { Origin: UI_ORIGIN, Authorization: "Bearer local-development-only-not-for-production" };
const png = await readFile(new URL("../fixtures/comparison-left.png", import.meta.url));
const gif = await readFile(new URL("../fixtures/two-frame.gif", import.meta.url));

async function seed(request) {
  const project = await request.post(API_BASE + "/api/projects", { headers, data: { name: "照片動畫分離", lat: 24.67, lng: 121.4 } }).then(r => r.json());
  const records = [];
  for (const [title, photos, day] of [["混合媒體", [png, gif, png], "03"], ["純GIF動畫", [gif], "04"]]) {
    const response = await request.post(`${API_BASE}/api/projects/${project.id}/events`, { headers, data: { title, description: "", record_kind: "event", date_precision: "date", occurred_at: "2026-12-" + day, photos: photos.map(bytes => `data:image/${bytes === gif ? "gif" : "png"};base64,${bytes.toString("base64")}`) } });
    expect(response.status()).toBe(201); records.push(await response.json());
  }
  return { project, records };
}
async function tiles(page) {
  await page.route("**/tile.openstreetmap.org/**", r => r.abort());
  await page.route("**/services.arcgisonline.com/**", r => r.abort());
}

test("photos and GIF use separate readers; only confirmed project photos can enter comparison", async ({page, request}) => {
  const {project, records} = await seed(request), heads = [];
  page.on("request", r => { if(r.method() === "HEAD" && /\/api\/photos\//.test(r.url())) heads.push(r.url()); });
  try {
    await tiles(page); await page.goto(`/#/projects/${project.id}`);
    const reader = await readRecord(page, "混合媒體");
    await expect(reader.getByRole("button", { name: "照片（2）", exact: true })).toBeVisible();
    await expect(reader.getByRole("button", { name: "GIF動畫（1）", exact: true })).toBeVisible();
    await expect(reader.getByAltText("混合媒體・照片 1", {exact:true})).toBeVisible();
    await expect(reader.locator(".reader-photo-pane img")).toHaveCount(1);
    await reader.getByRole("button", { name: "下一張照片", exact: true }).click();
    await expect(reader.getByAltText("混合媒體・照片 2", {exact:true})).toBeVisible();
    await expect(reader.locator(".reader-photo-pane img")).toHaveCount(1);
    await reader.getByRole("button", { name: "GIF動畫（1）", exact: true }).click();
    await expect(reader.getByAltText("混合媒體・GIF動畫 1", {exact:true})).toHaveAttribute("src", new RegExp(records[0].photos[1]));
    await expect(reader.locator(".reader-photo-pane")).toHaveCount(0);
    await reader.getByRole("button", { name: "照片比較", exact: true }).click();
    const compare = reader.getByRole("region", {name:"影像滑桿比較",exact:true});
    await expect(compare.getByLabel("左側影像", {exact:true}).locator("option")).toHaveCount(2);
    await expect(compare.getByLabel("左側影像", {exact:true})).not.toContainText("純GIF動畫");
    await expect(compare.locator(`img[src*="${records[0].photos[1]}"]`)).toHaveCount(0);
    await readRecord(page, "純GIF動畫");
    await expect(reader.getByRole("button", { name: "照片比較", exact: true })).toHaveCount(0);
    await expect(reader.getByAltText("純GIF動畫・GIF動畫 1", {exact:true})).toBeVisible();
    await expect(reader.getByText("紀錄資料 · 事件時間軸", {exact:true})).toBeVisible();
    await page.setViewportSize({width:390,height:844});
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(heads).toEqual([]);
  } finally { await request.delete(`${API_BASE}/api/projects/${project.id}`, {headers}); }
});

test("old API media without MIME stays readable as unclassified media and never enters comparison", async ({page, request}) => {
  const {project} = await seed(request);
  try {
    await tiles(page);
    await page.route(`**/api/projects/${project.id}/events*`, async route => {
      const response = await route.fetch(), data = await response.json();
      for (const record of data.items) delete record.photo_media;
      await route.fulfill({response,json:data});
    });
    await page.goto(`/#/projects/${project.id}`);
    const reader = await readRecord(page, "混合媒體");
    await expect(reader.getByRole("button", {name:"媒體（3）",exact:true})).toBeVisible();
    await expect(reader.locator(".reader-unknown-pane img")).toHaveCount(3);
    await expect(reader.getByRole("button", {name:"照片比較",exact:true})).toHaveCount(0);
  } finally { await request.delete(`${API_BASE}/api/projects/${project.id}`, {headers}); }
});

test("a failed GIF stays in the animation section and does not poison photos or the next record", async ({page, request}) => {
  const {project, records} = await seed(request);
  try {
    await tiles(page);
    await page.route(`**/api/photos/${records[0].photos[1]}`, route => route.abort());
    await page.goto(`/#/projects/${project.id}`);
    const reader = await readRecord(page, "混合媒體");
    await reader.getByRole("button", {name:"GIF動畫（1）",exact:true}).click();
    await expect(reader.getByRole("alert")).toHaveText("GIF動畫載入失敗，請稍後重試。");
    await reader.getByRole("button", {name:"照片（2）",exact:true}).click();
    await expect(reader.getByRole("alert")).toHaveCount(0);
    await expect(reader.getByAltText("混合媒體・照片 1", {exact:true})).toBeVisible();
    await readRecord(page, "純GIF動畫");
    await expect(reader.getByRole("alert")).toHaveCount(0);
    await expect(reader.getByAltText("純GIF動畫・GIF動畫 1", {exact:true})).toBeVisible();
  } finally { await request.delete(`${API_BASE}/api/projects/${project.id}`, {headers}); }
});

test("a delayed GIF failure from the previous record cannot overwrite a healthy current GIF", async ({page, request}) => {
  const {project, records} = await seed(request), pending = [];
  try {
    await tiles(page);
    await page.route(`**/api/photos/${records[0].photos[1]}`, route => { pending.push(route); });
    await page.goto(`/#/projects/${project.id}`);
    const reader = await readRecord(page, "混合媒體");
    await reader.getByRole("button", {name:"GIF動畫（1）",exact:true}).click();
    await expect.poll(() => pending.length).toBeGreaterThan(0);
    await readRecord(page, "純GIF動畫");
    const image = reader.getByAltText("純GIF動畫・GIF動畫 1", {exact:true});
    await expect.poll(() => image.evaluate(node => node.complete && node.naturalWidth > 0)).toBe(true);
    await expect(reader.getByRole("alert")).toHaveCount(0);
    await pending[0].abort();
    // Observe the actual old network error after the next image is already healthy.
    await page.waitForTimeout(150);
    await expect(reader.getByRole("alert")).toHaveCount(0);
    await expect(image).toBeVisible();
  } finally { await request.delete(`${API_BASE}/api/projects/${project.id}`, {headers}); }
});

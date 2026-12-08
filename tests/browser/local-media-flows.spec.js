import { recordStep } from "./support/forms";
import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import {
  enterEditMode,
  readRecord,
  showRecordManagement,
} from "./support/records";

const png = await readFile(
  new URL("../fixtures/comparison-left.png", import.meta.url),
);
const gif = await readFile(
  new URL("../fixtures/two-frame.gif", import.meta.url),
);
const project = {
  id: "local-media",
  name: "本機匯入流程",
  lat: 24.67,
  lng: 121.4,
};
const key = "local-development-only-not-for-production";
const record = (id, extra = {}) => ({
  id,
  project_id: project.id,
  title: id,
  description: "主要內容",
  media_description: "",
  record_kind: "event",
  category: "other",
  occurred_at: "2026-12-01",
  date_precision: "date",
  lat: project.lat,
  lng: project.lng,
  url: "",
  photos: [],
  photo_media: [],
  ...extra,
});
test.use({ reducedMotion: "reduce" });

async function setup(page, initial = []) {
  const records = structuredClone(initial),
    writes = [];
  await page.route("https://**/*", (route) => route.abort());
  await page.route("https://media-notes.example/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<h1>External reference</h1>",
    }),
  );
  await page.route("**/api/**", (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname;
    if (path.startsWith("/api/photos/"))
      return route.fulfill({
        contentType: path.endsWith("gif-a") ? "image/gif" : "image/png",
        body: path.endsWith("gif-a") ? gif : png,
      });
    if (path === "/api/admin/verify")
      return route.fulfill({ json: { ok: true } });
    if (
      ["POST", "PUT"].includes(request.method()) &&
      (path.endsWith("/events") || path.startsWith("/api/events/"))
    ) {
      const input = request.postDataJSON();
      writes.push(input);
      const existing = records.find(
        (item) => path === `/api/events/${item.id}`,
      );
      const saved = {
        ...record(existing?.id || `saved-${records.length}`),
        ...existing,
        ...input,
      };
      const at = records.findIndex((item) => item.id === saved.id);
      if (at < 0) records.push(saved);
      else records[at] = saved;
      return route.fulfill({ status: existing ? 200 : 201, json: saved });
    }
    return route.fulfill({
      json: {
        items:
          path === "/api/projects"
            ? [project]
            : path.endsWith("/events")
              ? records
              : [],
        next: null,
      },
    });
  });
  await page.goto(`/#/projects/${project.id}`);
  await expect(
    page.getByRole("heading", { name: project.name, exact: true }),
  ).toBeVisible();
  return { records, writes };
}
async function createForm(page) {
  await enterEditMode(page);
  await page.getByRole("button", { name: "＋ 新增事件", exact: true }).click();
  return page.locator("dialog[open]").filter({
    has: page.getByRole("heading", { name: "新增時間軸事件", exact: true }),
  });
}
async function order(...fields) {
  for (let i = 1; i < fields.length; i++)
    expect(
      await fields[i - 1].evaluate(
        (node, next) =>
          !!(
            node.compareDocumentPosition(next) &
            Node.DOCUMENT_POSITION_FOLLOWING
          ),
        await fields[i].elementHandle(),
      ),
    ).toBe(true);
}
const notes = (reader) =>
  reader.getByRole("region", { name: "匯入內容補充說明", exact: true });

test("record content precedes import controls; switching URL and files preserves each draft and TIF is unavailable", async ({
  page,
}) => {
  await setup(page);
  const form = await createForm(page);
  await expect(form.getByLabel("標題", { exact: true })).toBeVisible();
  await expect(form.getByLabel("所屬地區專案", { exact: true })).toHaveCount(0);
  await expect(form.getByLabel("主類型", { exact: true })).toHaveValue("event");
  await order(form.getByLabel("標題", {exact:true}), form.getByLabel("主類型", {exact:true}), form.getByLabel("主敘述", {exact:true}));
  await form.getByLabel("標題", {exact:true}).fill("匯入草稿");
  await recordStep(form,2);
  await order(form.getByLabel("日期（選填）", {exact:true}), form.getByLabel("緯度 Latitude", {exact:true}), form.getByLabel("資料來源（選填）", {exact:true}));
  await recordStep(form,3);
  const method = form.getByLabel("匯入類型", { exact: true });
  await expect(method).toHaveValue("url");
  await expect(
    form.getByLabel("匯入內容補充說明", { exact: true }),
  ).toHaveCount(0);
  await form
    .getByLabel("介紹網頁／圖片／雲端檔案網址（選填）", { exact: true })
    .fill("https://media-notes.example/article");
  await expect(method.locator('option[value="tif"]')).toBeDisabled();
  await method.selectOption("photos");
  await order(method, form.getByLabel("上傳照片（最多 5 張）", {exact:true}), form.getByLabel("匯入內容補充說明", {exact:true}));
  await form
    .getByLabel("上傳照片（最多 5 張）", { exact: true })
    .setInputFiles({ name: "field.png", mimeType: "image/png", buffer: png });
  await form
    .getByLabel("上傳 GIF 動畫", { exact: true })
    .setInputFiles({ name: "change.gif", mimeType: "image/gif", buffer: gif });
  await expect(form.locator(".photo-thumbnails figure")).toHaveCount(2);
  await form
    .getByLabel("匯入內容補充說明", { exact: true })
    .fill("照片與動畫共同補充\n保留第二行");
  await method.selectOption("url");
  await expect(
    form.getByLabel("匯入內容補充說明", { exact: true }),
  ).toHaveCount(0);
  await expect(
    form.getByLabel("介紹網頁／圖片／雲端檔案網址（選填）", { exact: true }),
  ).toHaveValue("https://media-notes.example/article");
  await method.selectOption("photos");
  await expect(form.locator(".photo-thumbnails figure")).toHaveCount(2);
  await expect(
    form.getByLabel("匯入內容補充說明", { exact: true }),
  ).toHaveValue("照片與動畫共同補充\n保留第二行");
  await method.focus();
  await page.keyboard.press("End");
  await expect(method).toHaveValue("photos");
  for (const accept of await form
    .locator('input[type="file"]')
    .evaluateAll((nodes) => nodes.map((node) => node.accept)))
    expect(accept).not.toMatch(/tiff?|geotiff/i);
  await form.getByRole("button", { name: "取消", exact: true }).click();
  await page.getByRole("button", { name: "所有地區專案", exact: true }).click();
  await page
    .getByRole("button", { name: "＋ 建立地區專案", exact: true })
    .click();
  await expect(
    page.locator("dialog[open]").getByLabel("匯入類型", { exact: true }),
  ).toHaveCount(0);
});

test("file notes save separately from the main text, survive export and edit, and do not leak into a new URL record", async ({
  page,
}) => {
  const { writes } = await setup(page);
  let form = await createForm(page);
  await form.getByLabel("標題", { exact: true }).fill("檔案補充紀錄");
  await form.getByLabel("主敘述", { exact: true }).fill("這是主敘述");
  await recordStep(form,3);
  await form.getByLabel("匯入類型", { exact: true }).selectOption("photos");
  await form
    .getByLabel("匯入內容補充說明", { exact: true })
    .fill("第一行補充\n第二行補充");
  await form.getByLabel("管理員金鑰", { exact: true }).fill(key);
  await form.getByLabel("管理員金鑰", {exact:true}).fill(key);
  await form.getByRole("button", { name: "儲存並公開", exact: true }).click();
  await expect(form).toHaveCount(0);
  expect(writes.at(-1)).toMatchObject({
    description: "這是主敘述",
    media_description: "第一行補充\n第二行補充",
  });
  const reader = await readRecord(page, "檔案補充紀錄");
  await expect(notes(reader)).toContainText("第一行補充\n第二行補充");
  await showRecordManagement(page);
  await page
    .getByRole("button", { name: "紀錄操作：檔案補充紀錄", exact: true })
    .click();
  await page
    .getByRole("button", { name: "編輯事件：檔案補充紀錄", exact: true })
    .click();
  form = page.locator("dialog[open]");
  await recordStep(form,3);
  await expect(form.getByLabel("匯入類型", { exact: true })).toHaveValue(
    "photos",
  );
  await expect(
    form.getByLabel("匯入內容補充說明", { exact: true }),
  ).toHaveValue("第一行補充\n第二行補充");
  await form.getByLabel("匯入內容補充說明", { exact: true }).fill("取消的草稿");
  await form.getByRole("button", { name: "取消", exact: true }).click();
  form = await createForm(page);
  await expect(form.getByLabel("標題", { exact: true })).toHaveValue("");
  await form.getByLabel("標題", {exact:true}).fill("純網址紀錄");
  await recordStep(form,3);
  await expect(form.getByLabel("匯入類型", { exact: true })).toHaveValue("url");
  await form.getByLabel("匯入類型", { exact: true }).selectOption("photos");
  await expect(
    form.getByLabel("匯入內容補充說明", { exact: true }),
  ).toHaveValue("");
  await form
    .getByLabel("匯入內容補充說明", { exact: true })
    .fill("網址模式不應新增這段");
  await form.getByLabel("匯入類型", { exact: true }).selectOption("url");
  await form
    .getByLabel("介紹網頁／圖片／雲端檔案網址（選填）", { exact: true })
    .fill("https://media-notes.example/article");
  await form.getByLabel("管理員金鑰", {exact:true}).fill(key);
  await form.getByRole("button", { name: "儲存並公開", exact: true }).click();
  await expect(form).toHaveCount(0);
  expect(writes.at(-1)).not.toHaveProperty("media_description");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "匯出專案", exact: true }).click();
  const exporting = page.getByRole("dialog", { name: "匯出紀錄", exact: true });
  await exporting.getByLabel("管理員金鑰", { exact: true }).fill(key);
  await exporting
    .getByRole("button", { name: "驗證並匯出", exact: true })
    .click();
  const exported = JSON.parse(
    await readFile(await (await download).path(), "utf8"),
  );
  expect(
    exported.events.find((item) => item.title === "檔案補充紀錄"),
  ).toMatchObject({
    description: "這是主敘述",
    media_description: "第一行補充\n第二行補充",
  });
});

test("stored file notes stay readable for photos, GIFs, unknown media, URLs and notes-only records without a comparison workflow", async ({
  page,
}) => {
  const text =
    '補充第一行\n<img src=x onerror="window.mediaNoteExecuted=true">';
  await setup(page, [
    record("一般影像", {
      photos: ["photo-a", "photo-b", "gif-a"],
      photo_media: [
        { id: "photo-a", mime: "image/png" },
        { id: "photo-b", mime: "image/png" },
        { id: "gif-a", mime: "image/gif" },
      ],
      media_description: text,
    }),
    record("未知媒體", { photos: ["old-photo"], media_description: text }),
    record("舊網址補充", {
      url: "https://media-notes.example/article",
      media_description: text,
    }),
    record("獨立補充", { media_description: text }),
  ]);
  for (const title of ["一般影像", "未知媒體", "舊網址補充", "獨立補充"]) {
    const reader = await readRecord(page, title);
    await expect(notes(reader)).toBeVisible();
    await expect(notes(reader)).toContainText(text);
    await expect(notes(reader).locator("img")).toHaveCount(0);
    await expect(
      reader.getByRole("button", { name: "照片比較", exact: true }),
    ).toHaveCount(0);
    await expect(
      reader.getByRole("region", { name: "影像滑桿比較", exact: true }),
    ).toHaveCount(0);
  }
  expect(await page.evaluate(() => window.mediaNoteExecuted)).toBeUndefined();
});

test("390px long file notes remain visible without losing the photo stage or reachable 44px navigation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page, [
    record("長補充照片", {
      photos: ["photo-a", "photo-b"],
      photo_media: [
        { id: "photo-a", mime: "image/png" },
        { id: "photo-b", mime: "image/png" },
      ],
      media_description:
        "可見的附件補充\n" + "長說明保留換行與捲動。\n".repeat(120),
    }),
  ]);
  await page
    .getByRole("combobox", { name: "外觀", exact: true })
    .selectOption("dark");
  const reader = await readRecord(page, "長補充照片");
  await expect(notes(reader)).toBeVisible();
  expect(
    await notes(reader).evaluate((node) => !!node.closest("details")?.open),
  ).toBe(true);
  const rect = await reader.boundingBox();
  expect(rect.y + rect.height).toBeLessThanOrEqual(844);
  expect(
    (await reader.locator(".photo-stage").boundingBox()).height,
  ).toBeGreaterThanOrEqual(48);
  const next = reader.getByRole("button", { name: "下一張照片", exact: true });
  expect((await next.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await reader.locator(".photo-slideshow").hover();
  await page.mouse.wheel(0, 500);
  await expect
    .poll(() =>
      next.evaluate((node) => {
        const b = node.getBoundingClientRect();
        return node.contains(
          document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2),
        );
      }),
    )
    .toBe(true);
  await next.click();
  await expect(
    reader.getByAltText("長補充照片・照片 2", { exact: true }),
  ).toBeVisible();
  await expect(notes(reader).locator("p")).toHaveCSS("white-space", "pre-wrap");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("record wizard validates each section before advancing and never submits a previous step", async ({page}) => {
  const {writes} = await setup(page);
  const form = await createForm(page);
  await expect(form.getByRole('list',{name:'填寫步驟',exact:true})).toBeVisible();
  await expect(form.getByLabel('主敘述',{exact:true})).toBeVisible();
  await expect(form.getByLabel('日期（選填）',{exact:true})).toHaveCount(0);
  await expect(form.getByLabel('匯入類型',{exact:true})).toHaveCount(0);
  await expect(form.getByRole('button',{name:'儲存並公開',exact:true})).toHaveCount(0);
  await form.getByLabel('標題',{exact:true}).press('Enter');
  await expect(form.getByLabel('標題',{exact:true})).toBeVisible();
  expect(writes).toEqual([]);
  await form.getByLabel('標題',{exact:true}).fill('分步保留的標題');
  await form.getByLabel('主敘述',{exact:true}).fill('未必填但保留的主文');
  await form.getByLabel('標題',{exact:true}).press('Enter');
  await expect(form.getByRole('heading',{name:'時間與地點',exact:true})).toBeVisible();
  await expect(form.getByLabel('標題',{exact:true})).toHaveCount(0);
  await form.getByLabel('時間（選填，臺灣 UTC+8）',{exact:true}).fill('12:00');
  await form.getByRole('button',{name:'下一步',exact:true}).click();
  await expect(form.getByRole('alert')).toContainText('填寫時間前請先選擇日期');
  await form.getByLabel('時間（選填，臺灣 UTC+8）',{exact:true}).fill('');
  await form.getByLabel('經度 Longitude',{exact:true}).fill('');
  await form.getByRole('button',{name:'下一步',exact:true}).click();
  await expect(form.getByRole('alert')).toContainText('請填寫經緯度');
  await form.getByLabel('緯度 Latitude',{exact:true}).fill('');
  await form.getByRole('button',{name:'下一步',exact:true}).click();
  await expect(form.getByRole('heading',{name:'匯入內容',exact:true})).toBeVisible();
  await form.getByLabel('匯入類型',{exact:true}).selectOption('photos');
  await form.getByLabel('匯入內容補充說明',{exact:true}).fill('第三步草稿');
  await form.getByRole('button',{name:'上一步',exact:true}).click();
  await form.getByRole('button',{name:'上一步',exact:true}).click();
  await expect(form.getByLabel('標題',{exact:true})).toHaveValue('分步保留的標題');
  await expect(form.getByLabel('主敘述',{exact:true})).toHaveValue('未必填但保留的主文');
  await form.getByRole('button',{name:'下一步',exact:true}).click();
  await form.getByRole('button',{name:'下一步',exact:true}).click();
  await expect(form.getByLabel('匯入內容補充說明',{exact:true})).toHaveValue('第三步草稿');
  expect(writes).toEqual([]);
  await form.getByRole('button',{name:'取消',exact:true}).click();
  const fresh=await createForm(page);
  await expect(fresh.getByLabel('標題',{exact:true})).toHaveValue('');
  await expect(fresh.getByLabel('匯入類型',{exact:true})).toHaveCount(0);
});

test("390px wizard keeps its current section and draft locked while a real photo is being prepared", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.addInitScript(() => {
    const original = window.createImageBitmap;
    let release;
    const gate = new Promise(resolve => {release=resolve;});
    window.releaseWizardPhoto=release;
    window.createImageBitmap=async (...args) => { await gate; return original(...args); };
  });
  const {writes}=await setup(page);
  await page.getByLabel('外觀',{exact:true}).selectOption('dark');
  const form=await createForm(page);
  await form.getByLabel('標題',{exact:true}).fill('照片處理中的草稿');
  await recordStep(form,3);
  await form.getByLabel('匯入類型',{exact:true}).selectOption('photos');
  await form.getByLabel('上傳照片（最多 5 張）',{exact:true}).setInputFiles({name:'pending.png',mimeType:'image/png',buffer:png});
  await expect(form.getByText('正在處理照片…',{exact:true})).toBeVisible();
  for(const name of ['上一步','取消','關閉表單']) await expect(form.getByRole('button',{name,exact:true})).toBeDisabled();
  await expect(form.getByLabel('匯入類型',{exact:true})).toBeDisabled();
  await expect(form.locator('.record-steps [aria-current=step]')).toContainText('3');
  await page.evaluate(()=>window.releaseWizardPhoto());
  await expect(form.locator('.photo-thumbnails figure')).toHaveCount(1);
  await expect(form.getByRole('button',{name:'上一步',exact:true})).toBeEnabled();
  expect(await form.evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true);
  const back=form.getByRole('button',{name:'上一步',exact:true});
  await back.scrollIntoViewIfNeeded();
  expect((await back.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await back.click();
  await recordStep(form,1);
  await expect(form.getByLabel('標題',{exact:true})).toHaveValue('照片處理中的草稿');
  expect(writes).toEqual([]);
});

test("a whitespace-only title cannot advance the required basic-content step", async ({page}) => {
  const {writes}=await setup(page);
  const form=await createForm(page);
  await form.getByLabel('標題',{exact:true}).fill('   ');
  await form.getByRole('button',{name:'下一步',exact:true}).click();
  await expect(form.locator('.record-steps [aria-current=step]')).toContainText('1');
  await expect(form.getByRole('alert')).toContainText('請填寫標題');
  await expect(form.getByLabel('標題',{exact:true})).toBeFocused();
  expect(writes).toEqual([]);
});

test("leaving the location step removes its preview map and returning preserves coordinates for a fresh preview", async ({page}) => {
  await setup(page);
  const form=await createForm(page);
  await form.getByLabel('標題',{exact:true}).fill('重新確認地點');
  await recordStep(form,2);
  await form.getByLabel('緯度 Latitude',{exact:true}).fill('24.7');
  await form.getByLabel('經度 Longitude',{exact:true}).fill('121.45');
  await form.getByRole('button',{name:'定位座標',exact:true}).click();
  const first=await form.getByLabel('座標定位預覽',{exact:true}).elementHandle();
  await expect(form.locator('.coordinate-map .leaflet-marker-icon')).toHaveCount(1);
  await recordStep(form,3);
  expect(await first.evaluate(node=>node.querySelector('.leaflet-map-pane'))).toBeNull();
  await recordStep(form,2);
  await expect(form.getByLabel('緯度 Latitude',{exact:true})).toHaveValue('24.7');
  await expect(form.getByLabel('經度 Longitude',{exact:true})).toHaveValue('121.45');
  await expect(form.getByLabel('座標定位預覽',{exact:true})).toHaveCount(0);
  await form.getByRole('button',{name:'定位座標',exact:true}).click();
  await expect(form.getByLabel('座標定位預覽',{exact:true})).toHaveClass(/leaflet-container/);
  await expect(form.locator('.coordinate-map .leaflet-marker-icon')).toHaveCount(1);
});

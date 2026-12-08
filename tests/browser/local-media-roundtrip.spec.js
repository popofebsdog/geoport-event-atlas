import { recordStep } from "./support/forms";
import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { API_BASE, UI_ORIGIN } from "./support/api";
import {
  enterEditMode,
  readRecord,
  showRecordManagement,
} from "./support/records";
const key = "local-development-only-not-for-production";
const headers = { Origin: UI_ORIGIN, Authorization: `Bearer ${key}` };
const png = await readFile(
  new URL("../fixtures/comparison-left.png", import.meta.url),
);
const gif = await readFile(
  new URL("../fixtures/two-frame.gif", import.meta.url),
);
test.use({ reducedMotion: "reduce" });
async function open(page, request) {
  const response = await request.post(`${API_BASE}/api/projects`, {
    headers,
    data: { name: "本機媒體保存驗收", lat: 24.67, lng: 121.4 },
  });
  expect(response.status()).toBe(201);
  const project = await response.json();
  await page.route("**/tile.openstreetmap.org/**", (route) => route.abort());
  await page.route("**/services.arcgisonline.com/**", (route) => route.abort());
  await page.route("**/api/events/*/media", (route) => route.fulfill({json:{kind:"web",verified:true}}));
  await page.route("https://media-notes.example/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<h1>Reference</h1>" }),
  );
  await page.goto(`/#/projects/${project.id}`);
  await enterEditMode(page);
  return project;
}
async function create(page) {
  await enterEditMode(page);
  await page.getByRole("button", { name: "＋ 新增事件", exact: true }).click();
  const form = page.locator("dialog[open]");
  return form;
}
async function edit(page, title) {
  await showRecordManagement(page);
  const operations = page.getByRole("button", { name: `紀錄操作：${title}`, exact: true });
  if (!(await operations.evaluate(node => node.parentElement.open))) await operations.click();
  await page
    .getByRole("button", { name: `編輯事件：${title}`, exact: true })
    .click();
  const form = page.locator("dialog[open]");
  return form;
}
async function save(form, editing = false) {
  await recordStep(form,3);
  await form.getByLabel("管理員金鑰", {exact:true}).fill(key);
  const page = form.page();
  const returned = page.waitForResponse(
    (response) =>
      response.request().method() === (editing ? "PUT" : "POST") &&
      /\/api\/(?:events\/[^/]+|projects\/[^/]+\/events)$/.test(
        new URL(response.url()).pathname,
      ),
  );
  await form
    .getByRole("button", {
      name: editing ? "儲存修改" : "儲存並公開",
      exact: true,
    })
    .click();
  const response = await returned;
  expect(response.ok()).toBe(true);
  const record = await response.json();
  await expect(form).toHaveCount(0);
  return { record, input: response.request().postDataJSON() };
}
async function stored(request, project, id) {
  const response = await request.get(
    `${API_BASE}/api/projects/${project.id}/events`,
  );
  expect(response.ok()).toBe(true);
  return (await response.json()).items.find((item) => item.id === id);
}

test("local files and a shared caption survive real save, reload, edit and export; deleting files does not erase their explanation", async ({
  page,
  request,
}) => {
  const project = await open(page, request);
  try {
    let form = await create(page);
    await form.getByLabel("標題", { exact: true }).fill("照片與GIF的補充");
    await form.getByLabel("主敘述", { exact: true }).fill("主敘述獨立保存");
    await recordStep(form,2);
    await form.getByLabel("日期（選填）", { exact: true }).fill("2026-12-07");
    await recordStep(form,3);
    await form.getByLabel("匯入類型", { exact: true }).selectOption("photos");
    await form
      .getByLabel("上傳照片（最多 5 張）", { exact: true })
      .setInputFiles({ name: "field.png", mimeType: "image/png", buffer: png });
    await expect(form.locator(".photo-thumbnails figure")).toHaveCount(1);
    await form
      .getByLabel("上傳 GIF 動畫", { exact: true })
      .setInputFiles({
        name: "history.gif",
        mimeType: "image/gif",
        buffer: gif,
      });
    await expect(form.locator(".photo-thumbnails figure")).toHaveCount(2);
    await form
      .getByLabel("匯入內容補充說明", { exact: true })
      .fill("第一行檔案說明\n第二行保留換行");
    const { record: created, input: createdInput } = await save(form);
    expect(created).toMatchObject({
      description: "主敘述獨立保存",
      media_description: "第一行檔案說明\n第二行保留換行",
      date_precision: "date",
      occurred_at: "2026-12-07",
    });
    expect(created.photos).toHaveLength(2);
    expect(created.photo_media.map(media => media.mime)).toEqual(["image/jpeg", "image/gif"]);
    expect(created.photo_media.map(media => media.id)).toEqual(created.photos);
    const photoResponse = await request.get(`${API_BASE}/api/photos/${created.photos[0]}`);
    expect(photoResponse.headers()["content-type"]).toBe("image/jpeg");
    expect(await photoResponse.body()).toEqual(Buffer.from(createdInput.photos[0].split(",")[1], "base64"));
    const gifId = created.photo_media.find(
      (media) => media.mime === "image/gif",
    ).id;
    expect(
      await (await request.get(`${API_BASE}/api/photos/${gifId}`)).body(),
    ).toEqual(gif);
    await page.reload();
    let reader = await readRecord(page, created.title);
    await expect(reader.getByAltText(`${created.title}・照片 1`, {exact:true})).toBeVisible();
    expect((await stored(request,project,created.id)).photo_media).toEqual(created.photo_media);
    await expect(
      reader.getByRole("region", { name: "匯入內容補充說明", exact: true }),
    ).toContainText(created.media_description);
    await expect(
      reader.getByRole("button", { name: "照片比較", exact: true }),
    ).toHaveCount(0);
    await reader
      .getByRole("button", { name: "GIF動畫（1）", exact: true })
      .click();
    await expect(
      reader.getByAltText(`${created.title}・GIF動畫 1`, { exact: true }),
    ).toBeVisible();
    form = await edit(page, created.title);
    await recordStep(form,3);
    await expect(form.getByLabel("匯入類型", { exact: true })).toHaveValue(
      "photos",
    );
    await expect(
      form.getByLabel("匯入內容補充說明", { exact: true }),
    ).toHaveValue(created.media_description);
    await form
      .getByLabel("匯入內容補充說明", { exact: true })
      .fill("已更新的檔案補充\n仍不是主敘述");
    const { record: updated } = await save(form, true);
    expect(updated.photos).toEqual(created.photos);
    expect(
      await (await request.get(`${API_BASE}/api/photos/${gifId}`)).body(),
    ).toEqual(gif);
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "匯出專案", exact: true }).click();
    const exporting = page.getByRole("dialog", {
      name: "匯出紀錄",
      exact: true,
    });
    await exporting.getByLabel("管理員金鑰", { exact: true }).fill(key);
    await exporting
      .getByRole("button", { name: "驗證並匯出", exact: true })
      .click();
    const data = JSON.parse(
      await readFile(await (await download).path(), "utf8"),
    );
    expect(data.events.find((item) => item.id === created.id)).toMatchObject({
      description: created.description,
      media_description: updated.media_description,
      photos: created.photos,
    });
    form = await edit(page, created.title);
    await recordStep(form,3);
    while (await form.locator(".photo-thumbnails button").count())
      await form.locator(".photo-thumbnails button").first().click();
    await save(form, true);
    expect(await stored(request, project, created.id)).toMatchObject({
      photos: [],
      media_description: updated.media_description,
    });
    reader = await readRecord(page, created.title);
    await expect(
      reader.getByRole("region", { name: "匯入內容補充說明", exact: true }),
    ).toContainText(updated.media_description);
    form = await edit(page, created.title);
    await recordStep(form,3);
    await form.getByLabel("匯入內容補充說明", { exact: true }).fill("");
    await save(form, true);
    expect(await stored(request, project, created.id)).toMatchObject({
      description: created.description,
      media_description: "",
    });
  } finally {
    await request.delete(`${API_BASE}/api/projects/${project.id}`, { headers });
  }
});

test("URL import creates no caption, preserves an existing legacy caption on edit and can explicitly clear it in file mode", async ({
  page,
  request,
}) => {
  const project = await open(page, request);
  try {
    const seeded = await request.post(
      `${API_BASE}/api/projects/${project.id}/events`,
      {
        headers,
        data: {
          date_precision: "none",
          occurred_at: null,
          title: "舊網址仍有檔案說明",
          description: "舊主文",
          url: "https://media-notes.example/legacy",
          media_description: "既有說明不可隱藏或抹除",
        },
      },
    );
    expect(seeded.status()).toBe(201);
    const original = await seeded.json();
    await page.reload();
    const reader = await readRecord(page, original.title);
    await expect(
      reader.getByRole("region", { name: "匯入內容補充說明", exact: true }),
    ).toContainText(original.media_description);
    let form = await edit(page, original.title);
    await expect(form.getByLabel("主敘述", {exact:true})).toHaveValue(original.description);
    await form.getByLabel("主敘述", {exact:true}).fill("更新主文但保留舊檔案說明");
    await recordStep(form,3);
    await expect(form.getByLabel("匯入類型", { exact: true })).toHaveValue(
      "url",
    );
    await expect(
      form.getByLabel("匯入內容補充說明", { exact: true }),
    ).toHaveCount(0);
    const { record: kept, input } = await save(form, true);
    expect(input).not.toHaveProperty("media_description");
    expect(kept.media_description).toBe(original.media_description);
    form = await edit(page, original.title);
    await recordStep(form,3);
    await form.getByLabel("匯入類型", { exact: true }).selectOption("photos");
    await form.getByLabel("匯入內容補充說明", { exact: true }).fill("");
    const { record: cleared } = await save(form, true);
    expect(cleared).toMatchObject({ url: original.url, media_description: "" });
    form = await create(page);
    await form.getByLabel("標題", { exact: true }).fill("新的純網址");
    await recordStep(form,3);
    await form
      .getByLabel("介紹網頁／圖片／雲端檔案網址（選填）", { exact: true })
      .fill("https://media-notes.example/new");
    const { record: created, input: newInput } = await save(form);
    expect(newInput).not.toHaveProperty("media_description");
    expect(created.media_description).toBe("");
  } finally {
    await request.delete(`${API_BASE}/api/projects/${project.id}`, { headers });
  }
});

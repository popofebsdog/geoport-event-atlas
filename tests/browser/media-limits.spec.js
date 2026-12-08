import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { API_BASE, UI_ORIGIN } from "./support/api";
import { recordStep } from "./support/forms";
import { enterEditMode, showRecordManagement } from "./support/records";

const key = "local-development-only-not-for-production";
const headers = { Origin: UI_ORIGIN, Authorization: `Bearer ${key}` };
const gif = await readFile(new URL("../fixtures/two-frame.gif", import.meta.url));
const gifFile = { name: "animated.gif", mimeType: "image/gif", buffer: gif };
const gifData = "data:image/gif;base64," + gif.toString("base64");
const caption = "五個附件共同說明\n拒絕新增時不可遺失";
const fields = { title: "原有五個混合附件", description: "原主要敘述",
  media_description: caption, date_precision: "none", occurred_at: null,
  record_kind: "event", url: "" };

const limitsTest = test.extend({
  limitProject: async ({ request }, use) => {
    const response = await request.post(`${API_BASE}/api/projects`, {
      headers, data: { name: "隔離媒體數量上限", lat: 24.67, lng: 121.4 },
    });
    expect(response.status()).toBe(201);
    const project = await response.json();
    try { await use(project); }
    finally { await request.delete(`${API_BASE}/api/projects/${project.id}`, { headers }); }
  },
});
limitsTest.use({ reducedMotion: "reduce" });

// Browser PNG encoding produces valid, distinct files, rather than arbitrary
// buffers or identical v-for keys. Uploading still uses the real photo decoder.
async function pngFiles(page, count, offset = 0) {
  const encoded = await page.evaluate(({ count, offset }) => Array.from({ length: count }, (_, index) => {
    const canvas = document.createElement("canvas");
    canvas.width = 24; canvas.height = 20;
    const context = canvas.getContext("2d"), value = index + offset;
    context.fillStyle = `rgb(${30 + value * 23},${210 - value * 19},${45 + value * 17})`;
    context.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png").split(",")[1];
  }), { count, offset });
  return encoded.map((data, index) => ({ name: `photo-${offset + index}.png`,
    mimeType: "image/png", buffer: Buffer.from(data, "base64") }));
}
const dataURI = (file) => `data:${file.mimeType};base64,${file.buffer.toString("base64")}`;
const sources = (form) => form.locator(".photo-thumbnails img")
  .evaluateAll((images) => images.map((image) => image.getAttribute("src")));
async function expectAttachments(form, expected) {
  await expect(form.locator(".photo-thumbnails figure")).toHaveCount(expected.length);
  expect(await sources(form)).toEqual(expected);
  await expect(form.getByLabel("匯入內容補充說明", { exact: true })).toHaveValue(caption);
  await expect.poll(() => form.locator(".photo-thumbnails img").evaluateAll(
    (images) => images.every((image) => image.complete && image.naturalWidth > 0),
  )).toBe(true);
}
async function pageFor(page, project) {
  await page.route("**/tile.openstreetmap.org/**", (route) => route.abort());
  await page.route("**/services.arcgisonline.com/**", (route) => route.abort());
  await page.goto(`/#/projects/${project.id}`);
  await expect(page.getByRole("heading", { name: project.name, exact: true })).toBeVisible();
}
async function createForm(page) {
  await enterEditMode(page);
  await page.getByRole("button", { name: "＋ 新增事件", exact: true }).click();
  const form = page.locator("dialog[open]");
  await form.getByLabel("標題", { exact: true }).fill("新增五個混合附件");
  await form.getByLabel("主敘述", { exact: true }).fill("數量驗證的主要敘述");
  await recordStep(form, 3);
  await form.getByLabel("匯入類型", { exact: true }).selectOption("photos");
  await form.getByLabel("匯入內容補充說明", { exact: true }).fill(caption);
  return form;
}
async function editForm(page, title) {
  await showRecordManagement(page);
  const operations = page.getByRole("button", { name: `紀錄操作：${title}`, exact: true });
  if (!(await operations.evaluate((node) => node.parentElement.open))) await operations.click();
  await page.getByRole("button", { name: `編輯事件：${title}`, exact: true }).click();
  const form = page.locator("dialog[open]");
  await recordStep(form, 3);
  await expect(form.getByLabel("匯入類型", { exact: true })).toHaveValue("photos");
  return form;
}
async function save(form, editing = false) {
  await form.getByLabel("管理員金鑰", { exact: true }).fill(key);
  const response = form.page().waitForResponse((response) =>
    response.request().method() === (editing ? "PUT" : "POST") &&
    /\/api\/(?:events\/[^/]+|projects\/[^/]+\/events)$/.test(new URL(response.url()).pathname));
  await form.getByRole("button", { name: editing ? "儲存修改" : "儲存並公開", exact: true }).click();
  const returned = await response;
  expect(returned.ok()).toBe(true);
  await expect(form).toHaveCount(0);
  return { record: await returned.json(), input: returned.request().postDataJSON() };
}
async function listed(request, project) {
  const response = await request.get(`${API_BASE}/api/projects/${project.id}/events`);
  expect(response.ok()).toBe(true);
  return (await response.json()).items;
}
async function seed(request, project, files) {
  const response = await request.post(`${API_BASE}/api/projects/${project.id}/events`, {
    headers, data: { ...fields, photos: [...files.map(dataURI), gifData] },
  });
  expect(response.status()).toBe(201);
  return response.json();
}
async function photoBytes(request, ids) {
  return Promise.all(ids.map(async (id) => {
    const response = await request.get(`${API_BASE}/api/photos/${id}`);
    expect(response.ok()).toBe(true);
    return { id, mime: response.headers()["content-type"], bytes: await response.body() };
  }));
}

limitsTest("new wizard rejects overflow atomically, keeps four photos plus GIF and can save the unchanged selection", async ({ page, request, limitProject: project }) => {
  await pageFor(page, project);
  const files = await pngFiles(page, 7), form = await createForm(page);
  const photoInput = form.getByLabel("上傳照片（最多 5 張）", { exact: true });
  const gifInput = form.getByLabel("上傳 GIF 動畫", { exact: true });
  await photoInput.setInputFiles(files.slice(0, 4));
  await expect(form.locator(".photo-thumbnails figure")).toHaveCount(4);
  const firstFour = await sources(form);
  await photoInput.setInputFiles(files.slice(4, 6));
  await expect(form.getByRole("alert")).toContainText(/最多\s*5/);
  await expectAttachments(form, firstFour);
  await gifInput.setInputFiles(gifFile);
  await expect(form.locator(".photo-thumbnails figure")).toHaveCount(5);
  const five = await sources(form);
  for (const [input, file] of [[photoInput, files[6]], [gifInput, gifFile]]) {
    await input.setInputFiles(file);
    await expect(form.getByRole("alert")).toContainText(/最多\s*5/);
    await expectAttachments(form, five);
  }
  expect(await listed(request, project)).toHaveLength(0);
  const { record, input } = await save(form);
  expect(input.photos).toEqual(five);
  expect(record.photos).toHaveLength(5);
  expect(new Set(record.photos).size).toBe(5);
  expect(record.media_description).toBe(caption);
  expect(record.photo_media.map((media) => media.mime)).toEqual([
    "image/jpeg", "image/jpeg", "image/jpeg", "image/jpeg", "image/gif",
  ]);
  const stored = await photoBytes(request, record.photos);
  stored.forEach((photo, index) => expect(photo.bytes).toEqual(Buffer.from(five[index].split(",")[1], "base64")));
  expect(stored.at(-1).bytes).toEqual(gif);

  // Exercise removal before any IDs exist, separately from editing stored IDs.
  const draft = await createForm(page);
  await draft.getByLabel("上傳照片（最多 5 張）", { exact: true }).setInputFiles(files.slice(0, 4));
  await draft.getByLabel("上傳 GIF 動畫", { exact: true }).setInputFiles(gifFile);
  await expect(draft.locator(".photo-thumbnails figure")).toHaveCount(5);
  const draftFive = await sources(draft);
  await draft.getByRole("button", { name: "移除附件 1", exact: true }).click();
  await expectAttachments(draft, draftFive.slice(1));
  await draft.getByLabel("上傳照片（最多 5 張）", { exact: true }).setInputFiles(files[6]);
  await expect(draft.locator(".photo-thumbnails figure")).toHaveCount(5);
  const replacement = await sources(draft);
  expect(replacement.slice(0, 4)).toEqual(draftFive.slice(1));
  const replacementSaved = await save(draft);
  expect(replacementSaved.input.photos).toEqual(replacement);
  expect(replacementSaved.record.photos).toHaveLength(5);
  expect(replacementSaved.record.media_description).toBe(caption);
});

limitsTest("editing five stored attachments rejects the sixth, then removal makes room without losing retained IDs or caption", async ({ page, request, limitProject: project }) => {
  const files = await pngFiles(page, 5);
  const original = await seed(request, project, files.slice(0, 4));
  const before = await photoBytes(request, original.photos);
  await pageFor(page, project);
  const form = await editForm(page, original.title);
  const five = await sources(form);
  expect(five).toEqual(original.photos.map((id) => `${API_BASE}/api/photos/${id}`));
  for (const [input, file] of [
    [form.getByLabel("上傳照片（最多 5 張）", { exact: true }), files[4]],
    [form.getByLabel("上傳 GIF 動畫", { exact: true }), gifFile],
  ]) {
    await input.setInputFiles(file);
    await expect(form.getByRole("alert")).toContainText(/最多\s*5/);
    await expectAttachments(form, five);
  }
  const unchanged = (await listed(request, project))[0];
  expect(unchanged.photos).toEqual(original.photos);
  expect(unchanged.photo_media).toEqual(original.photo_media);
  expect(unchanged.media_description).toBe(caption);
  await form.getByRole("button", { name: "移除附件 1", exact: true }).click();
  await expectAttachments(form, five.slice(1));
  expect((await listed(request, project))[0].photos).toEqual(original.photos);
  await form.getByLabel("上傳照片（最多 5 張）", { exact: true }).setInputFiles(files[4]);
  await expect(form.locator(".photo-thumbnails figure")).toHaveCount(5);
  const { record, input } = await save(form, true);
  expect(input.photos.slice(0, 4)).toEqual(original.photos.slice(1));
  expect(record.photos).toHaveLength(5);
  expect(record.photos).toEqual(expect.arrayContaining(original.photos.slice(1)));
  expect(record.photos).not.toContain(original.photos[0]);
  expect(record.media_description).toBe(caption);
  expect(await photoBytes(request, original.photos.slice(1))).toEqual(before.slice(1));
  expect((await request.get(`${API_BASE}/api/photos/${original.photos[0]}`)).status()).toBe(404);
});

limitsTest("API rejects six valid mixed attachments on create and update without changing existing records or bytes", async ({ page, request, limitProject: project }) => {
  const files = await pngFiles(page, 5);
  const original = await seed(request, project, files.slice(0, 4));
  const before = await listed(request, project);
  const bytes = await photoBytes(request, original.photos);
  for (const [path, method, photos] of [
    [`/api/projects/${project.id}/events`, "POST", [...files.slice(0, 4).map(dataURI), gifData, dataURI(files[4])]],
    [`/api/events/${original.id}`, "PUT", [...original.photos, gifData]],
  ]) {
    const response = await request.fetch(API_BASE + path, { method, headers,
      data: { ...fields, title: "不得寫入", media_description: "不得覆蓋補述", photos } });
    expect(response.status()).toBe(400);
    expect((await response.json()).error).toMatch(/最多\s*5/);
    expect(await listed(request, project)).toEqual(before);
    expect(await photoBytes(request, original.photos)).toEqual(bytes);
  }
});

import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { API_BASE, UI_ORIGIN } from "./support/api";
import { enterEditMode, showRecordManagement } from "./support/records";
import { recordStep } from "./support/forms";

const key = "local-development-only-not-for-production";
const headers = { Origin: UI_ORIGIN, Authorization: `Bearer ${key}` };
const png = await readFile(new URL("../fixtures/comparison-left.png", import.meta.url));
const gif = await readFile(new URL("../fixtures/two-frame.gif", import.meta.url));
const contents = {
  title: "斷線後仍是同一筆媒體草稿",
  description: "主文必須保留，不能誤寫成附件補充。",
  media_description: "第一行附件說明\n第二行保留換行",
  source: "本機可靠保存驗收",
  url: "https://media-resilience.example/reference",
  occurred_at: "2026-12-08",
  date_precision: "date",
  record_kind: "survey",
  lat: 24.7,
  lng: 121.45,
};
test.use({ reducedMotion: "reduce" });

async function records(request, project) {
  const response = await request.get(`${API_BASE}/api/projects/${project.id}/events`);
  expect(response.ok()).toBe(true);
  return (await response.json()).items;
}
async function verify(form) {
  const challenge=form.getByRole("button",{name:"完成本機測試驗證",exact:true});
  await expect(challenge).toBeVisible();
  await challenge.click();
  await expect(challenge).toBeDisabled();
}
async function selectPreparedFile(form, label, file) {
  const input = form.getByLabel(label, {exact:true});
  await input.setInputFiles(file);
  // selectPhotos finally clears the chosen file and releases photoBusy. Wait
  // for that bounded phase before the unchanged five-second preview checks.
  await expect(input, `附件處理完成後應清空檔案欄位：${file.name}`)
    .toHaveValue("", {timeout:15000});
  await expect(input).toBeEnabled();
  await expect(form.getByRole("alert"), `附件處理不可失敗：${file.name}`).toHaveCount(0);
}
async function fixture(page, request) {
  // This spec supplies its own public test sitekey, independent of the CLI/CI
  // environment. Only the two public configuration reads are substituted;
  // Challenge render/callback/remount and workspace validation stay unchanged.
  const configuredModules = new Set();
  const modules = ["/src/components/Challenge.vue", "/src/composables/useAtlasWorkspace.js"];
  await page.route(/\/src\/(?:components\/Challenge\.vue|composables\/useAtlasWorkspace\.js)(?:\?.*)?$/, async route => {
    const url = new URL(route.request().url());
    if (url.searchParams.has("type")) return route.continue();
    const response = await route.fetch();
    expect(response.ok()).toBe(true);
    const source = await response.text();
    const setting = "import.meta.env.VITE_TURNSTILE_SITE_KEY";
    expect(source, `public sitekey read in ${url.pathname}`).toContain(setting);
    await route.fulfill({response, body:source.replaceAll(setting, JSON.stringify("local-resilience-test-widget"))});
    configuredModules.add(url.pathname);
  });
  // A local test widget exercises the real Challenge callback/remount flow.
  // No public CAPTCHA or browser security setting is changed.
  await page.addInitScript(() => {
    let count=0;
    window.turnstile={
      render(container,options) {
        const number=++count,button=document.createElement("button");
        button.type="button"; button.textContent="完成本機測試驗證";
        button.onclick=()=>{ options.callback(`local-challenge-${number}`); button.disabled=true; };
        container.append(button);
        return number;
      },
      remove() {},
    };
  });
  const response = await request.post(`${API_BASE}/api/projects`, {
    headers, data: { name: "本機媒體重試驗收", lat: 24.67, lng: 121.4 },
  });
  expect(response.status()).toBe(201);
  const project = await response.json();
  await page.route("**/tile.openstreetmap.org/**", route => route.abort());
  await page.route("**/services.arcgisonline.com/**", route => route.abort());
  await page.goto(`/#/projects/${project.id}`);
  await expect.poll(() => [...configuredModules].sort()).toEqual([...modules].sort());
  await enterEditMode(page);
  await page.getByRole("button", {name:"＋ 新增事件",exact:true}).click();
  const form = page.locator("dialog[open]");
  await form.getByLabel("標題",{exact:true}).fill(contents.title);
  await form.getByLabel("主類型",{exact:true}).selectOption(contents.record_kind);
  await form.getByLabel("主敘述",{exact:true}).fill(contents.description);
  await recordStep(form,2);
  await form.getByLabel("日期（選填）",{exact:true}).fill(contents.occurred_at);
  await form.getByLabel("緯度 Latitude",{exact:true}).fill(String(contents.lat));
  await form.getByLabel("經度 Longitude",{exact:true}).fill(String(contents.lng));
  await form.getByLabel("資料來源（選填）",{exact:true}).fill(contents.source);
  await recordStep(form,3);
  await form.getByLabel("介紹網頁／圖片／雲端檔案網址（選填）",{exact:true}).fill(contents.url);
  await form.getByLabel("匯入類型",{exact:true}).selectOption("photos");
  await selectPreparedFile(form,"上傳照片（最多 5 張）",{name:"field.png",mimeType:"image/png",buffer:png});
  await expect(form.locator(".photo-thumbnails figure")).toHaveCount(1);
  await selectPreparedFile(form,"上傳 GIF 動畫",{name:"field.gif",mimeType:"image/gif",buffer:gif});
  await expect(form.locator(".photo-thumbnails figure")).toHaveCount(2);
  await form.getByLabel("匯入內容補充說明",{exact:true}).fill(contents.media_description);
  await form.getByLabel("管理員金鑰",{exact:true}).fill(key);
  await verify(form);
  return {project,form,previews:await form.locator(".photo-thumbnails img").evaluateAll(nodes=>nodes.map(node=>node.src))};
}
async function preserved(form, previews, values = contents) {
  await expect(form).toBeVisible();
  const failureNotice = await form.getByRole("alert").innerText();
  await expect(form.getByRole("status")).toContainText("保存結果尚未確認");
  await expect(form.getByRole("status")).toContainText("關閉不會撤銷可能已完成的保存");
  await expect(form.getByLabel("匯入類型",{exact:true})).toHaveValue("photos");
  await expect(form.getByLabel("匯入類型",{exact:true})).toBeDisabled();
  await expect(form.getByLabel("匯入內容補充說明",{exact:true})).toHaveValue(values.media_description);
  await expect(form.getByLabel("匯入內容補充說明",{exact:true})).toBeDisabled();
  expect(await form.locator(".photo-thumbnails img").evaluateAll(nodes=>nodes.map(node=>node.src))).toEqual(previews);
  for (const name of ["上傳照片（最多 5 張）","上傳 GIF 動畫"]) await expect(form.getByLabel(name,{exact:true})).toBeDisabled();
  for (const remove of await form.locator(".photo-thumbnails button").all()) await expect(remove).toBeDisabled();
  await expect(form.getByLabel("管理員金鑰",{exact:true})).toBeEnabled();
  await recordStep(form,2);
  for (const [name,value] of [["日期（選填）",values.occurred_at],["時間（選填，臺灣 UTC+8）",""],["緯度 Latitude",String(values.lat)],["經度 Longitude",String(values.lng)],["資料來源（選填）",values.source]]) {
    await expect(form.getByLabel(name,{exact:true})).toHaveValue(value);
    await expect(form.getByLabel(name,{exact:true})).toBeDisabled();
  }
  await recordStep(form,1);
  for (const [name,value] of [["標題",values.title],["主類型",values.record_kind],["主敘述",values.description]]) {
    await expect(form.getByLabel(name,{exact:true})).toHaveValue(value);
    await expect(form.getByLabel(name,{exact:true})).toBeDisabled();
  }
  await recordStep(form,3);
  await expect(form.getByRole("alert")).toHaveText(failureNotice);
}
function sameSubmission(first, retry, {challenge = true} = {}) {
  expect(first.submission_id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  const {token:firstToken,...firstBody}=first,{token:retryToken,...retryBody}=retry;
  expect(retryBody).toEqual(firstBody);
  if (challenge) {
    expect(firstToken).toMatch(/^local-challenge-/);
    expect(retryToken).toMatch(/^local-challenge-/);
    expect(retryToken).not.toBe(firstToken);
  }
}
async function saved(request, project, expectedId) {
  const items=await records(request,project);
  expect(items).toHaveLength(1);
  expect(items[0]).toMatchObject(contents);
  if (expectedId) expect(items[0].id).toBe(expectedId);
  expect(items[0].photos).toHaveLength(2);
  expect(items[0].photo_media.map(media=>media.mime)).toEqual(["image/jpeg","image/gif"]);
  const response=await request.get(`${API_BASE}/api/photos/${items[0].photo_media[1].id}`);
  expect(response.headers()["content-type"]).toBe("image/gif");
  expect(await response.body()).toEqual(gif);
  return items[0];
}
const submit = form => form.getByRole("button",{name:/^(儲存並公開|儲存修改|重試保存)$/,exact:true});
const postResponse = (page,project) => page.waitForResponse(response=>response.request().method()==="POST" && new URL(response.url()).pathname===`/api/projects/${project.id}/events`);


test("a network failure before the server receives the request retains the complete draft and retry creates one row", async ({page,request})=>{
  const {project,form,previews}=await fixture(page,request);
  let posts=0;
  const inputs=[];
  try {
    await page.route(`**/api/projects/${project.id}/events`, route=>{
      if(route.request().method()!=="POST")return route.continue();
      posts++;
      inputs.push(route.request().postDataJSON());
      return posts===1?route.abort("internetdisconnected"):route.continue();
    });
    await submit(form).click();
    await expect(form.getByRole("alert")).not.toBeEmpty();
    await expect(form.getByRole("button",{name:"重試保存",exact:true})).toBeDisabled();
    expect(await records(request,project)).toEqual([]);
    await preserved(form,previews);
    await expect(submit(form)).toBeDisabled();
    await verify(form);
    const response=postResponse(page,project);
    await submit(form).click();
    expect((await response).status()).toBe(201);
    await expect(form).toHaveCount(0);
    expect(posts).toBe(2);
    sameSubmission(inputs[0],inputs[1]);
    await saved(request,project);
  } finally {
    await request.delete(`${API_BASE}/api/projects/${project.id}`,{headers});
  }
});


test("a committed create whose response misses the 15000ms deadline retains the draft and retry must not create a second record", async ({page,request})=>{
  const {project,form,previews}=await fixture(page,request);
  let posts=0, pending, release, backend, markCommitted;
  const inputs=[];
  const held=new Promise(resolve=>{release=resolve;});
  const committed=new Promise(resolve=>{markCommitted=resolve;});
  try {
    await page.route(`**/api/projects/${project.id}/events`,route=>{
      if(route.request().method()!=="POST")return route.continue();
      posts++;
      inputs.push(route.request().postDataJSON());
      if(posts!==1)return route.continue();
      pending=(async()=>{
        try {
          const response=await route.fetch();
          expect(response.status()).toBe(201);
          backend=await response.json();
          markCommitted();
          await held;
          await route.fulfill({response});
        } finally {markCommitted();}
      })();
      return pending;
    });
    const clockStart=new Date("2026-12-08T00:00:00Z");
    await page.clock.install({time:clockStart});
    await page.clock.pauseAt(new Date(clockStart.getTime()+1000));
    await submit(form).click();
    await committed;
    expect(backend).toMatchObject(contents);
    await saved(request,project,backend.id);
    await page.clock.runFor(14999);
    await expect(form.getByRole("button",{name:"儲存中…",exact:true})).toBeDisabled();
    await expect(form.getByRole("alert")).toHaveCount(0);
    await page.clock.runFor(1);
    await expect(form.getByRole("alert")).toHaveText("連線逾時");
    await expect(form.getByRole("button",{name:"重試保存",exact:true})).toBeDisabled();
    release();
    await pending;
    await expect(form).toBeVisible();
    await expect(form.getByRole("alert")).toHaveText("連線逾時");
    await preserved(form,previews);
    await expect(submit(form)).toBeDisabled();
    await verify(form);
    const returned=postResponse(page,project);
    await submit(form).click();
    expect((await returned).ok()).toBe(true);
    await expect(form).toHaveCount(0);
    expect(posts).toBe(2);
    sameSubmission(inputs[0],inputs[1]);
    await saved(request,project,backend.id);
  } finally {
    release();
    await pending?.catch(()=>{});
    await request.delete(`${API_BASE}/api/projects/${project.id}`,{headers});
  }
});


test("rapid trusted save clicks and Enter issue one POST and lock steps and attachments until its real commit response",async({page,request})=>{
  const {project,form}=await fixture(page,request);
  let posts=0,pending,release,markCommitted;
  const held=new Promise(resolve=>{release=resolve;});
  const committed=new Promise(resolve=>{markCommitted=resolve;});
  try {
    await page.route(`**/api/projects/${project.id}/events`,route=>{
      if(route.request().method()!=="POST")return route.continue();
      posts++;
      pending=(async()=>{
        try {
          const response=await route.fetch();
          expect(response.status()).toBe(201);
          markCommitted();
          await held;
          await route.fulfill({response});
        } finally {markCommitted();}
      })();
      return pending;
    });
    await submit(form).scrollIntoViewIfNeeded();
    await expect(submit(form)).toBeInViewport();
    const box=await submit(form).boundingBox();
    await page.mouse.dblclick(box.x+box.width/2,box.y+box.height/2,{delay:10});
    await expect.poll(()=>posts).toBe(1);
    await committed;
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
    await expect(form.getByRole("button",{name:"儲存中…",exact:true})).toBeDisabled();
    for(const name of ["上一步","取消","關閉表單"])
      await expect(form.getByRole("button",{name,exact:true})).toBeDisabled();
    for(const name of ["匯入類型","上傳照片（最多 5 張）","上傳 GIF 動畫"])
      await expect(form.getByLabel(name,{exact:true})).toBeDisabled();
    for(const button of await form.locator(".photo-thumbnails button").all()) await expect(button).toBeDisabled();
    expect(posts).toBe(1);
    await saved(request,project);
    release();
    await pending;
    await expect(form).toHaveCount(0);
    expect(posts).toBe(1);
    await saved(request,project);
  } finally {
    release();
    await pending?.catch(()=>{});
    await request.delete(`${API_BASE}/api/projects/${project.id}`,{headers});
  }
});

for (const failure of ["server error", "unreadable success body", "empty success object", "HTTP timeout"])
  test(`a committed ${failure} keeps the immutable submission and replays the same row with a fresh verification token`, async({page,request})=>{
    const {project,form,previews}=await fixture(page,request),inputs=[];
    let original;
    try {
      await page.route(`**/api/projects/${project.id}/events`,async route=>{
        if(route.request().method()!=="POST")return route.continue();
        inputs.push(route.request().postDataJSON());
        if(inputs.length!==1)return route.continue();
        const response=await route.fetch();
        expect(response.status()).toBe(201);
        original=await response.json();
        return failure==="server error" || failure === "HTTP timeout"
          ? route.fulfill({status:failure === "HTTP timeout" ? 408 : 503,json:{error:"暫時無法確認保存"}})
          : failure === "unreadable success body" ? route.fulfill({status:201,contentType:"application/json",body:"unfinished-json"}) : route.fulfill({status:201,json:{}});
      });
      await submit(form).click();
      await expect(form.getByRole("alert")).not.toBeEmpty();
      await saved(request,project,original.id);
      await preserved(form,previews);
      await expect(form.getByRole("button",{name:"重試保存",exact:true})).toBeDisabled();
      await verify(form);
      const response=postResponse(page,project);
      await submit(form).click();
      expect((await response).ok()).toBe(true);
      await expect(form).toHaveCount(0);
      sameSubmission(inputs[0],inputs[1]);
      const result=await saved(request,project,original.id);
      expect(result.photos).toEqual(original.photos);
    } finally {await request.delete(`${API_BASE}/api/projects/${project.id}`,{headers});}
  });

test("a definite 400 before any unknown result unlocks the draft for correction and starts a new submission",async({page,request})=>{
  const {project,form}=await fixture(page,request),inputs=[];
  try {
    await page.route(`**/api/projects/${project.id}/events`,async route=>{
      if(route.request().method()!=="POST")return route.continue();
      const input=route.request().postDataJSON(); inputs.push(input);
      if(inputs.length!==1)return route.continue();
      // Inject an invalid title into this attempt only; validation and rejection
      // still execute on the real backend, with no database write.
      const response=await route.fetch({postData:JSON.stringify({...input,title:""})});
      expect(response.status()).toBe(400);
      return route.fulfill({response});
    });
    await submit(form).click();
    await expect(form.getByRole("alert")).not.toBeEmpty();
    expect(await records(request,project)).toEqual([]);
    await expect(form.getByRole("status")).toHaveCount(0);
    await expect(form.getByLabel("匯入內容補充說明",{exact:true})).toBeEnabled();
    await form.getByLabel("匯入內容補充說明",{exact:true}).fill("修正後的說明");
    await recordStep(form,1);
    await expect(form.getByLabel("標題",{exact:true})).toBeEnabled();
    await form.getByLabel("標題",{exact:true}).fill("可修正的有效標題");
    await recordStep(form,3);
    await verify(form);
    const response=postResponse(page,project);
    await submit(form).click();
    expect((await response).status()).toBe(201);
    await expect(form).toHaveCount(0);
    expect(inputs[0].submission_id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(inputs[1].submission_id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(inputs[1].submission_id).not.toBe(inputs[0].submission_id);
    const rows=await records(request,project);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({title:"可修正的有效標題",media_description:"修正後的說明",description:contents.description});
  } finally {await request.delete(`${API_BASE}/api/projects/${project.id}`,{headers});}
});

for (const status of [409,410])
  test(`a ${status} receipt conflict never unlocks an uncertain submission or silently chooses a new key`,async({page,request})=>{
    const {project,form,previews}=await fixture(page,request),inputs=[];
    try {
      await page.route(`**/api/projects/${project.id}/events`,route=>{
        if(route.request().method()!=="POST")return route.continue();
        inputs.push(route.request().postDataJSON());
        return route.fulfill({status,json:{error:"保存識別已被使用，請確認紀錄"}});
      });
      await submit(form).click();
      await expect(form.getByRole("alert")).toHaveText("保存識別已被使用，請確認紀錄");
      await preserved(form,previews);
      await verify(form);
      await submit(form).click();
      await expect(form.getByRole("alert")).toHaveText("保存識別已被使用，請確認紀錄");
      await expect(form.getByLabel("匯入內容補充說明",{exact:true})).toBeDisabled();
      sameSubmission(inputs[0],inputs[1]);
      expect(await records(request,project)).toEqual([]);
    } finally {await request.delete(`${API_BASE}/api/projects/${project.id}`,{headers});}
  });

test("cancelling an uncertain save clears the locked snapshot so a new form gets a distinct submission",async({page,request})=>{
  const {project,form,previews}=await fixture(page,request),inputs=[];
  try {
    await page.route(`**/api/projects/${project.id}/events`,route=>{
      if(route.request().method()!=="POST")return route.continue();
      inputs.push(route.request().postDataJSON());
      return inputs.length===1?route.abort("internetdisconnected"):route.continue();
    });
    await submit(form).click();
    await expect(form.getByRole("alert")).not.toBeEmpty();
    await preserved(form,previews);
    await form.getByRole("button",{name:"取消",exact:true}).click();
    await expect(form).toHaveCount(0);
    await page.getByRole("button",{name:"＋ 新增事件",exact:true}).click();
    const fresh=page.locator("dialog[open]");
    await expect(fresh.getByLabel("標題",{exact:true})).toHaveValue("");
    await expect(fresh.getByLabel("標題",{exact:true})).toBeEnabled();
    await fresh.getByLabel("標題",{exact:true}).fill("新的獨立紀錄");
    await recordStep(fresh,3);
    await expect(fresh.getByRole("status")).toHaveCount(0);
    await expect(fresh.getByLabel("匯入類型",{exact:true})).toHaveValue("url");
    await fresh.getByLabel("管理員金鑰",{exact:true}).fill(key);
    await verify(fresh);
    const response=postResponse(page,project);
    await submit(fresh).click();
    expect((await response).status()).toBe(201);
    await expect(fresh).toHaveCount(0);
    expect(inputs[0].submission_id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(inputs[1].submission_id).not.toBe(inputs[0].submission_id);
    const rows=await records(request,project);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({title:"新的獨立紀錄",photos:[],media_description:""});
  } finally {await request.delete(`${API_BASE}/api/projects/${project.id}`,{headers});}
});

test("wrong authentication after an unknown commit cannot unlock its snapshot or change its key",async({page,request})=>{
  const {project,form,previews}=await fixture(page,request),inputs=[];
  let original;
  try {
    await page.route(`**/api/projects/${project.id}/events`,async route=>{
      if(route.request().method()!=="POST")return route.continue();
      inputs.push(route.request().postDataJSON());
      if(inputs.length!==1)return route.continue();
      const response=await route.fetch();
      expect(response.status()).toBe(201);
      original=await response.json();
      return route.abort("connectionreset");
    });
    await submit(form).click();
    await expect(form.getByRole("alert")).not.toBeEmpty();
    await preserved(form,previews);
    await form.getByLabel("管理員金鑰",{exact:true}).fill("incorrect-local-key");
    await verify(form);
    const denied=postResponse(page,project);
    await submit(form).click();
    expect((await denied).status()).toBe(403);
    await expect(form.getByRole("alert")).toHaveText("需要管理員權限");
    await preserved(form,previews);
    sameSubmission(inputs[0],inputs[1]);
    await form.getByLabel("管理員金鑰",{exact:true}).fill(key);
    await verify(form);
    const returned=postResponse(page,project);
    await submit(form).click();
    expect((await returned).status()).toBe(201);
    await expect(form).toHaveCount(0);
    sameSubmission(inputs[1],inputs[2]);
    const result=await saved(request,project,original.id);
    expect(result.photos).toEqual(original.photos);
  } finally {await request.delete(`${API_BASE}/api/projects/${project.id}`,{headers});}
});

test("an edited record with a new file replays the same PUT after a lost response without replacing its committed photo IDs",async({page,request})=>{
  const {project,form}=await fixture(page,request),inputs=[];
  try {
    const createdResponse=postResponse(page,project);
    await submit(form).click();
    const response=await createdResponse;
    expect(response.status()).toBe(201);
    const initialInput=response.request().postDataJSON(),original=await response.json();
    await expect(form).toHaveCount(0);
    await showRecordManagement(page);
    await page.getByRole("button",{name:`紀錄操作：${contents.title}`,exact:true}).click();
    await page.getByRole("button",{name:`編輯事件：${contents.title}`,exact:true}).click();
    const editor=page.locator("dialog[open]");
    const edited={...contents,description:"編輯後仍是同筆紀錄",media_description:"追加檔案的說明\n換行仍保留"};
    await editor.getByLabel("主敘述",{exact:true}).fill(edited.description);
    await recordStep(editor,3);
    await editor.getByLabel("匯入內容補充說明",{exact:true}).fill(edited.media_description);
    await selectPreparedFile(editor,"上傳照片（最多 5 張）",{name:"new-field.png",mimeType:"image/png",buffer:png});
    await expect(editor.locator(".photo-thumbnails figure")).toHaveCount(3);
    const previews=await editor.locator(".photo-thumbnails img").evaluateAll(nodes=>nodes.map(node=>node.src));
    let committed;
    await page.route(`**/api/events/${original.id}`,async route=>{
      if(route.request().method()!=="PUT")return route.continue();
      inputs.push(route.request().postDataJSON());
      if(inputs.length!==1)return route.continue();
      const response=await route.fetch();
      expect(response.status()).toBe(200);
      committed=await response.json();
      return route.abort("connectionreset");
    });
    await submit(editor).click();
    await expect(editor.getByRole("alert")).not.toBeEmpty();
    await preserved(editor,previews,edited);
    expect(await records(request,project)).toHaveLength(1);
    expect(committed.photos).toHaveLength(3);
    expect(committed.photos.slice(0,2)).toEqual(original.photos);
    expect(inputs[0].submission_id).not.toBe(initialInput.submission_id);
    const returned=page.waitForResponse(response=>response.request().method()==="PUT"&&new URL(response.url()).pathname===`/api/events/${original.id}`);
    await submit(editor).click();
    expect((await returned).status()).toBe(200);
    await expect(editor).toHaveCount(0);
    sameSubmission(inputs[0],inputs[1],{challenge:false});
    const rows=await records(request,project);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({...edited,id:original.id,photos:committed.photos});
    expect(rows[0].photo_media).toEqual(committed.photo_media);
    expect(rows[0].photo_media.map(media=>media.mime)).toEqual(["image/jpeg","image/gif","image/jpeg"]);
    const gifResponse=await request.get(`${API_BASE}/api/photos/${rows[0].photos[1]}`);
    expect(await gifResponse.body()).toEqual(gif);
  } finally {await request.delete(`${API_BASE}/api/projects/${project.id}`,{headers});}
});

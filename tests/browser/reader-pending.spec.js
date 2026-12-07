import { test, expect } from "@playwright/test";

async function setup(page, { autoCommit = false } = {}) {
  const source = await (
    await page.request.get("/src/components/EventReader.vue")
  ).text();
  const vue = source.match(/from ["']([^"']*\/vue\.js[^"']*)["']/)[1];
  const requests = [];
  page.on("request", (request) => requests.push(request.url()));
  await page.route("https://reader.example/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<p>原始內容</p>" }),
  );
  await page.route("**/api/events/*/media", (route) =>
    route.fulfill({ json: { kind: "web", verified: true } }),
  );
  await page.route("**/__reader-pending", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><head><meta charset="utf-8"><style>main{height:600px;width:600px}</style></head><body><div id="app"></div><script type="module">
import {createApp,h,ref,provide} from '${vue}';
import '/src/styles/index.css';
import Reader from '/src/components/EventReader.vue';
import {workspaceKey} from '/src/composables/workspaceContext.js';
createApp({setup(){
 const old={id:'old',title:'先前紀錄',record_kind:'event',photos:[],url:'https://reader.example/old',occurred_at:'2026-12-01',lat:24,lng:121};
 const target={...old,id:'new',title:'等待定位紀錄',url:'https://reader.example/new'};
 const third={...old,id:'third',title:'第三筆定位紀錄',url:'https://reader.example/third'};
 const all=[old,target,third];
 const activeEvent=ref(null),pendingEvent=ref(null),kind=ref('event');
 provide(workspaceKey,{activeEvent,pendingEvent,activeRecordKind:kind,events:ref(all),historyEvents:ref(all),visibleEvents:ref([old]),focusedEvent:ref(old),focusedEventId:ref('old'),readerWide:ref(false),dateFormat:value=>value||'無日期',readTourEvent:id=>{const target=all.find(row=>row.id===id);pendingEvent.value=target;if(${autoCommit})setTimeout(()=>{activeEvent.value=target;pendingEvent.value=null},300)},closeReader:()=>{activeEvent.value=null;pendingEvent.value=null;}});
 return ()=>h('main',[h('button',{onClick:()=>pendingEvent.value=target},'定位新紀錄'),h('button',{onClick:()=>activeEvent.value=old},'開啟舊紀錄'),h('button',{onClick:()=>activeEvent.value={...old,url:'',description:'只有文字的紀錄說明'}},'開啟純文字紀錄'),h('button',{onClick:()=>{activeEvent.value=pendingEvent.value;pendingEvent.value=null;}},'完成定位'),h(Reader)]);
}}).mount('#app');
</script></body></html>`,
    }),
  );
  await page.goto("/__reader-pending");
  return requests;
}
const reader = (page) =>
  page.getByRole("dialog", { name: "事件網頁閱讀區", exact: true });

test("initial pending navigation reserves a neutral cancellable Reader without loading the target media", async ({
  page,
}) => {
  const requests = await setup(page);
  await page.getByRole("button", { name: "定位新紀錄", exact: true }).click();
  await expect(reader(page)).toBeVisible();
  await expect(reader(page)).toHaveAttribute("aria-busy", "true");
  await expect(
    reader(page).getByText("正在前往紀錄位置…", { exact: true }),
  ).toHaveAttribute("role", "status");
  await expect(
    reader(page).getByRole("button", { name: "關閉事件網頁", exact: true }),
  ).toBeFocused();
  await expect(reader(page).locator("iframe,img")).toHaveCount(0);
  await expect(
    reader(page).getByRole("heading", { name: "等待定位紀錄", exact: true }),
  ).toHaveCount(0);
  expect(
    requests.some((url) =>
      /reader\.example\/new|\/api\/events\/new\/media/.test(url),
    ),
  ).toBe(false);
  await reader(page)
    .getByRole("button", { name: "關閉事件網頁", exact: true })
    .click();
  await expect(reader(page)).toHaveCount(0);
});

test("pending navigation keeps the old Reader and history controls until the target is committed", async ({
  page,
}) => {
  const requests = await setup(page);
  await page.getByRole("button", { name: "開啟舊紀錄", exact: true }).click();
  await expect(reader(page).locator("iframe")).toHaveAttribute(
    "src",
    "https://reader.example/old",
  );
  await expect(
    reader(page).getByRole("button", { name: "下一筆事件", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "定位新紀錄", exact: true }).click();
  await expect(reader(page)).toHaveAttribute("aria-busy", "true");
  await expect(
    reader(page).getByText("正在前往紀錄位置…", { exact: true }),
  ).toHaveAttribute("role", "status");
  await expect(
    reader(page).getByRole("heading", { name: "先前紀錄", exact: true }),
  ).toBeVisible();
  await expect(reader(page).locator("iframe")).toHaveAttribute(
    "src",
    "https://reader.example/old",
  );
  expect(
    requests.some((url) =>
      /reader\.example\/new|\/api\/events\/new\/media/.test(url),
    ),
  ).toBe(false);
  await page.getByRole("button", { name: "完成定位", exact: true }).click();
  await expect(reader(page)).toHaveAttribute("aria-busy", "false");
  await expect(
    reader(page).getByRole("heading", { name: "等待定位紀錄", exact: true }),
  ).toBeVisible();
  await expect(reader(page).locator("iframe")).toHaveAttribute(
    "src",
    "https://reader.example/new",
  );
});

test("rapid Reader next actions advance from the pending target while the old content stays mounted", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("button", { name: "開啟舊紀錄", exact: true }).click();
  const next = reader(page).getByRole("button", {
    name: "下一筆事件",
    exact: true,
  });
  await next.click();
  await expect(
    reader(page).getByRole("heading", { name: "先前紀錄", exact: true }),
  ).toBeVisible();
  await next.click();
  await page.getByRole("button", { name: "完成定位", exact: true }).click();
  await expect(
    reader(page).getByRole("heading", { name: "第三筆定位紀錄", exact: true }),
  ).toBeVisible();
  await expect(reader(page).locator("iframe")).toHaveAttribute(
    "src",
    "https://reader.example/third",
  );
});

test("text-only records retain the reading area without an empty photo stage", async ({
  page,
}) => {
  await setup(page);
  await page
    .getByRole("button", { name: "開啟純文字紀錄", exact: true })
    .click();
  await expect(
    reader(page).getByText("只有文字的紀錄說明", { exact: true }),
  ).toBeVisible();
  await expect(
    reader(page).getByRole("region", { name: "照片幻燈片", exact: true }),
  ).not.toBeVisible();
  await expect(reader(page).locator("iframe,img")).toHaveCount(0);
});

test.describe("retained photo touch identity", () => {
  test.use({ hasTouch: true });
  test("a gesture begun in old retained media must not advance the committed record", async ({
    page,
  }) => {
    const image = await import("node:fs/promises").then((fs) =>
      fs.readFile(new URL("../fixtures/comparison-left.png", import.meta.url)),
    );
    const source = await (
      await page.request.get("/src/components/EventReader.vue")
    ).text();
    const vue = source.match(/from ["']([^"']*\/vue\.js[^"']*)["']/)[1];
    await page.route("**/api/photos/**", (route) =>
      route.fulfill({ contentType: "image/png", body: image }),
    );
    await page.route("**/__photo-review", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><html><head><meta charset='utf-8'></head><body><main style='height:650px;width:600px'><div id='app'></div></main><script type='module'>
 import {createApp,h,ref,provide}from'${vue}';import'/src/styles/index.css';import Reader from'/src/components/EventReader.vue';import{workspaceKey}from'/src/composables/workspaceContext.js';
 createApp({setup(){const make=id=>({id,title:id,record_kind:'event',photos:[id+'1',id+'2',id+'3'],photo_media:[1,2,3].map(n=>({id:id+n,mime:'image/png'})),description:'照片測試'});const a=make('A'),b=make('B'),activeEvent=ref(null),pendingEvent=ref(null);
 provide(workspaceKey,{activeEvent,pendingEvent,activeRecordKind:ref('event'),events:ref([a,b]),historyEvents:ref([a,b]),readerWide:ref(false),readTourEvent:()=>{},dateFormat:()=>'',closeReader:()=>activeEvent.value=null});
 return()=>h('div',[h('button',{onClick:()=>activeEvent.value=a},'開始A'),h('button',{onClick:()=>{pendingEvent.value=b;setTimeout(()=>{activeEvent.value=b;pendingEvent.value=null},800)}},'前往B'),h(Reader)]);}}).mount('#app');</script></body></html>`,
      }),
    );
    await page.goto("/__photo-review");
    await page.getByRole("button", { name: "開始A", exact: true }).click();
    const slides = page.getByRole("region", {
      name: "照片幻燈片",
      exact: true,
    });
    await expect(
      slides.getByAltText("A・照片 1", { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "前往B", exact: true }).click();
    const box = await slides.locator(".photo-stage").boundingBox();
    const x = box.x + box.width * 0.65,
      y = box.y + box.height / 2;
    const cdp = await page.context().newCDPSession(page);
    try {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y }],
      });
      await expect(
        page.getByRole("heading", { name: "B", exact: true }),
      ).toBeVisible();
      for (let i = 1; i <= 6; i++)
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x: x - i * 15, y }],
        });
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      await expect(
        slides.getByText("第 1 / 3 張", { exact: true }),
      ).toBeVisible();
    } finally {
      await cdp.detach();
    }
  });
});

test("Reader Enter can advance repeatedly without losing the enabled history control focus", async ({
  page,
}) => {
  await setup(page, { autoCommit: true });
  await page.getByRole("button", { name: "開啟舊紀錄", exact: true }).click();
  const close = reader(page).getByRole("button", {
    name: "關閉事件網頁",
    exact: true,
  });
  await expect(close).toBeFocused();
  const next = reader(page).getByRole("button", {
    name: "下一筆事件",
    exact: true,
  });
  await next.focus();
  await page.keyboard.press("Enter");
  await expect(
    reader(page).getByRole("heading", { name: "等待定位紀錄", exact: true }),
  ).toBeVisible();
  await expect(next).toBeEnabled();
  await expect(next).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(
    reader(page).getByRole("heading", { name: "第三筆定位紀錄", exact: true }),
  ).toBeVisible();
  await expect(next).toBeDisabled();
  await expect(close).toBeFocused();
});

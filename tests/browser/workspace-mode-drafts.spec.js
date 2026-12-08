import { recordStep } from "./support/forms";
import { test, expect } from "@playwright/test";
import { API_BASE, UI_ORIGIN } from "./support/api";
import { readRecord, showHistoryEntries } from "./support/records";

const headers = {
  Origin: UI_ORIGIN,
  Authorization: "Bearer local-development-only-not-for-production",
};
const modeTest = test.extend({
  draftProject: async ({ request }, use) => {
    const response = await request.post(`${API_BASE}/api/projects`, {
      headers,
      data: { name: "草稿模式保護", lat: 24.67, lng: 121.4 },
    });
    expect(response.status()).toBe(201);
    const project = await response.json();
    try {
      await use(project);
    } finally {
      await request.delete(`${API_BASE}/api/projects/${project.id}`, {
        headers,
      });
    }
  },
});
async function open(page, project) {
  await page.route("**/tile.openstreetmap.org/**", (route) => route.abort());
  await page.route("**/services.arcgisonline.com/**", (route) => route.abort());
  await page.goto(`/#/projects/${project.id}`);
  await page.getByRole("button", { name: "新增模式", exact: true }).click();
  await page.getByRole("button", { name: "＋ 新增事件", exact: true }).click();
  const form = page.locator("dialog[open]");
  await expect(form).toBeVisible();
  return form;
}
const mode = (page, name) =>
  page.getByRole("button", { name, exact: true, includeHidden: true });

modeTest(
  "an unsaved form keeps its draft and blocks mode switching until the user cancels",
  async ({ page, draftProject: project }) => {
    const writes = [];
    page.on("request", (request) => {
      if (
        request.url().startsWith(API_BASE + "/api/") &&
        !["GET", "HEAD", "OPTIONS"].includes(request.method())
      )
        writes.push(request.url());
    });
    const form = await open(page, project);
    await form
      .getByLabel("標題", { exact: true })
      .fill("尚未公開的現場草稿");
    await form
      .getByLabel("主敘述", { exact: true })
      .fill("取消之前必須保留原始內容。");
    await expect(mode(page, "導覽模式")).toBeDisabled();
    await expect(mode(page, "新增模式")).toBeDisabled();
    await expect(form.getByLabel("標題", { exact: true })).toHaveValue(
      "尚未公開的現場草稿",
    );
    await expect(form.getByLabel("主敘述", { exact: true })).toHaveValue(
      "取消之前必須保留原始內容。",
    );
    await form.getByRole("button", { name: "關閉表單", exact: true }).click();
    await expect(form).toHaveCount(0);
    await expect(mode(page, "導覽模式")).toBeEnabled();
    await mode(page, "導覽模式").click();
    await expect(mode(page, "導覽模式")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(
      page.getByRole("heading", { name: project.name, exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("dialog", { name: "事件網頁閱讀區", exact: true }),
    ).toHaveCount(0);
    expect(writes).toEqual([]);
  },
);

modeTest(
  "a real pending save cannot switch modes or cancel, and the saved record is readable after entering guide mode",
  async ({ page, request, draftProject: project }) => {
    let release, pending;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    try {
      await page.route(`**/api/projects/${project.id}/events`, (route) => {
        if (route.request().method() !== "POST") return route.continue();
        pending = (async () => {
          const response = await route.fetch();
          expect(response.status()).toBe(201);
          await gate;
          await route.fulfill({ response });
        })();
        return pending;
      });
      const form = await open(page, project);
      await form
        .getByLabel("標題", { exact: true })
        .fill("保存後可導覽的紀錄");
      await form
        .getByLabel("主敘述", { exact: true })
        .fill("等待實際儲存回應，不丟草稿。");
      await recordStep(form,3);
      await form
        .getByLabel("管理員金鑰", { exact: true })
        .fill("local-development-only-not-for-production");
      await Promise.all([
        page.waitForRequest(
          (request) =>
            request.method() === "POST" &&
            request.url().endsWith(`/api/projects/${project.id}/events`),
        ),
        form.getByRole("button", { name: "儲存並公開", exact: true }).click(),
      ]);
      await expect(mode(page, "導覽模式")).toBeDisabled();
      await expect(mode(page, "新增模式")).toBeDisabled();
      await expect(
        form.getByRole("button", { name: "關閉表單", exact: true }),
      ).toBeDisabled();
      await expect(form.getByRole("button",{name:"上一步",exact:true})).toBeDisabled();
      await expect(form.locator(".record-steps [aria-current=step]")).toContainText("3");
      expect((await page.request.get(`${API_BASE}/api/projects/${project.id}/events`).then(r=>r.json())).items[0].title).toBe("保存後可導覽的紀錄");
      release();
      await expect(form).toHaveCount(0);
      await expect(mode(page, "導覽模式")).toBeEnabled();
      await mode(page, "導覽模式").click();
      const reader = await readRecord(page, "保存後可導覽的紀錄");
      await expect(reader.locator("header h2")).toHaveText(
        "保存後可導覽的紀錄",
      );
      const saved = await request
        .get(`${API_BASE}/api/projects/${project.id}/events`)
        .then((response) => response.json());
      expect(saved.items).toHaveLength(1);
      expect(saved.items[0]).toMatchObject({
        title: "保存後可導覽的紀錄",
        description: "等待實際儲存回應，不丟草稿。",
        record_kind: "event",
        photos: [],
      });
    } finally {
      release();
      await pending?.catch(() => {});
    }
  },
);

modeTest(
  "switching to edit during a pending trip rejects its late arrival instead of opening a Reader",
  async ({ page, request, draftProject: project }) => {
    const saved = await request.post(
      `${API_BASE}/api/projects/${project.id}/events`,
      {
        headers,
        data: {
          title: "待定位的紀錄",
          description: "完成移動前切換工作目的",
          occurred_at: "2026-12-01T01:00:00Z",
          lat: 24.69,
          lng: 121.42,
        },
      },
    );
    expect(saved.status()).toBe(201);
    const source = await (
      await page.request.get("/src/composables/useProjectMap.js")
    ).text();
    const leaflet = source.match(/from ["']([^"']*\/leaflet\.js[^"']*)["']/)[1];
    await page.route("**/src/main.js*", async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        body:
          `import __L from '${leaflet}';
const __fly=__L.Map.prototype.flyTo;
__L.Map.prototype.flyTo=function(...args){
 const map=this;
 window.releaseModeTrip=()=>new Promise((resolve,reject)=>{
  const done=()=>{
   const point=map.latLngToContainerPoint(args[0]),size=map.getSize();
   const pixelError=Math.hypot(point.x-size.x/2,point.y-size.y/2);
   if(pixelError>1||Math.abs(map.getZoom()-args[1])>.001)return;
   clearTimeout(timer);map.off('moveend',done);resolve({pixelError});
  };
  const timer=setTimeout(()=>{map.off('moveend',done);reject(new Error('delayed camera did not reach its target'))},10000);
  map.on('moveend',done);__fly.apply(map,args);done();
 });
 return this;
};\n` + (await response.text()),
      });
    });
    await page.route("**/tile.openstreetmap.org/**", (route) => route.abort());
    await page.route("**/services.arcgisonline.com/**", (route) =>
      route.abort(),
    );
    await page.goto(`/#/projects/${project.id}`);
    await showHistoryEntries(page);
    await page.getByRole("button", { name: "事件歷程", exact: true }).click();
    const reader = page.getByRole("dialog", {
      name: "事件網頁閱讀區",
      exact: true,
    });
    await expect(reader).toHaveAttribute("aria-busy", "true");
    await expect(reader.locator("header h2,iframe,img")).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => typeof window.releaseModeTrip))
      .toBe("function");
    await mode(page, "新增模式").click();
    await expect(reader).toHaveCount(0);
    await expect(mode(page, "新增模式")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    // Deliver the actual delayed public camera operation, rather than fabricating moveend.
    const arrival = await page.evaluate(() => window.releaseModeTrip());
    expect(arrival.pixelError).toBeLessThanOrEqual(1);
    await expect(reader).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: project.name, exact: true }),
    ).toBeVisible();
    await expect(mode(page, "新增模式")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  },
);

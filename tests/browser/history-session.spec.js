import { test, expect } from "@playwright/test";

async function setup(page) {
  const source = await (await page.request.get("/src/composables/useAtlasWorkspace.js")).text();
  const vue = source.match(/from ["']([^"']*\/vue\.js[^"']*)["']/)[1];
  await page.route("https://**/*", route => route.abort());
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    const records = ["event", "survey", "event", "simulation"].map((kind, index) => ({ id: String(index + 1), project_id: "scope", title: `${kind}-${index}`, record_kind: kind, occurred_at: `2026-12-0${index + 1}T01:00:00Z`, category: "other", lat: 24.67 + index * .01, lng: 121.4 + index * .01, photos: [] }));
    return route.fulfill({ json: { items: path === "/api/projects" ? [{ id: "scope", name: "隔離檢核", lat: 24.67, lng: 121.4 }] : path.endsWith("/events") ? records : [], next: null } });
  });
  await page.route("**/__history-session", route => route.fulfill({ contentType: "text/html", body: `<!doctype html><html><head><meta charset="utf-8"><style>#map{width:700px;height:400px}</style></head><body><div id="app"></div><script type="module">
    import {createApp,h} from '${vue}';
    import {useAtlasWorkspace} from '/src/composables/useAtlasWorkspace.js';
    import '/src/styles/index.css';
    createApp({setup(){const w=useAtlasWorkspace();window.historyHarness=w;return ()=>h('div',[
      h('div',{id:'map'}),
      ...Object.entries({session:w.historySession?.value??'',kind:w.activeRecordKind.value,reader:w.activeEvent.value?.record_kind||''}).map(([name,value])=>h('output',{'data-testid':name},value)),
      ...Object.entries({'event start':()=>w.startEventHistory?.(),'investigation start':w.startInvestigation,'event kind':()=>w.setRecordKind('event'),'simulation kind':()=>w.setRecordKind('simulation'),'empty research':()=>w.setRecordKind('research'),'all parent':()=>w.setRecordKind('all'),'event parent':()=>w.setRecordKind('event'),'investigation parent':()=>w.startInvestigation(),'exit':()=>w.exitHistory?.(),'close reader':w.closeReader,'map simulation':()=>w.view(w.events.value.find(e=>e.record_kind==='simulation'))}).map(([name,click])=>h('button',{onClick:click},name))
    ]);}}).mount('#app');
    </script></body></html>` }));
  await page.goto("/__history-session#/projects/scope");
  await expect.poll(() => page.evaluate(() => window.historyHarness?.events.value.length)).toBe(4);
}
const output = (page, name) => page.getByTestId(name);
const visibleKinds = page => page.evaluate(() => window.historyHarness.visibleEvents.value.map(record => record.record_kind));

test("event history is an isolated collection and cannot jump to a different parent or kind", async ({ page }) => {
  await setup(page);
  await page.getByRole("button", { name: "event start", exact: true }).click();
  await expect(output(page, "session")).toHaveText("event");
  expect(await visibleKinds(page)).toEqual(["event", "event"]);
  await page.getByRole("button", { name: "investigation parent", exact: true }).click();
  await page.getByRole("button", { name: "simulation kind", exact: true }).click();
  await expect(output(page, "session")).toHaveText("event");
  await expect(output(page, "reader")).toHaveText("event");
  expect(await visibleKinds(page)).toEqual(["event", "event"]);
  await page.getByRole("button", { name: "close reader", exact: true }).click();
  await expect(output(page, "session")).toHaveText("");
  await expect(output(page, "kind")).toHaveText("event");
});

test("investigation keeps its session across data subclasses and an empty subclass until explicit exit", async ({ page }) => {
  await setup(page);
  await page.getByRole("button", { name: "investigation start", exact: true }).click();
  await expect(output(page, "session")).toHaveText("investigation");
  await expect(output(page, "reader")).toHaveText("survey");
  await page.getByRole("button", { name: "event kind", exact: true }).click();
  await expect(output(page, "kind")).toHaveText("survey");
  await page.getByRole("button", { name: "simulation kind", exact: true }).click();
  await expect(output(page, "reader")).toHaveText("simulation");
  expect(await visibleKinds(page)).toEqual(["simulation"]);
  await page.getByRole("button", { name: "empty research", exact: true }).click();
  await expect(output(page, "reader")).toHaveText("");
  await expect(output(page, "session")).toHaveText("investigation");
  await page.getByRole("button", { name: "event parent", exact: true }).click();
  await expect(output(page, "kind")).toHaveText("research");
  await page.getByRole("button", { name: "exit", exact: true }).click();
  await expect(output(page, "session")).toHaveText("");
  await expect(output(page, "kind")).toHaveText("all");
  expect(await visibleKinds(page)).toHaveLength(4);
});

test("opening a map record from All starts the matching history rather than a mixed reader", async ({ page }) => {
  await setup(page);
  await page.getByRole("button", { name: "all parent", exact: true }).click();
  await page.getByRole("button", { name: "map simulation", exact: true }).click();
  await expect(output(page, "session")).toHaveText("investigation");
  await expect(output(page, "kind")).toHaveText("simulation");
  expect(await visibleKinds(page)).toEqual(["simulation"]);
});

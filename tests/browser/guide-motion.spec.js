import { test, expect } from "@playwright/test";

async function setup(page, kind = "event") {
  const source = await (await page.request.get("/src/composables/useAtlasWorkspace.js")).text();
  const vue = source.match(/from ["']([^"']*\/vue\.js[^"']*)["']/)[1];
  await page.route("https://**/*", (route) => route.abort());
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const points = [[24.67, 121.4], [24.67, 121.4], [24.6704, 121.4004], [22.6, 120.3]];
    return route.fulfill({ json: { items: path === "/api/projects"
      ? [{ id: "motion", name: "真實導覽相機", lat: 24.67, lng: 121.4 }]
      : path.endsWith("/events") ? points.map(([lat, lng], i) => ({
        id: String(i + 1), project_id: "motion", title: `紀錄${i + 1}`, record_kind: kind,
        occurred_at: `2026-12-0${i + 1}T01:00:00Z`, category: "other", lat, lng, photos: [],
      })) : [], next: null } });
  });
  await page.route("**/__guide-motion", (route) => route.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset="utf-8"><style>#map{width:700px;height:400px}</style><div id="app"></div><script type="module">
import {createApp,h,watch} from '${vue}';
import {useAtlasWorkspace} from '/src/composables/useAtlasWorkspace.js';
import '/src/styles/index.css';
createApp({setup(){const w=useAtlasWorkspace();window.motion=w;window.motionTrace={flights:[],moves:[],commits:[]};
watch(w.mapRef,map=>{if(!map)return;const original=map.flyTo;map.flyTo=function(point,zoom,options){window.motionTrace.flights.push({point:{lat:point.lat,lng:point.lng},zoom,options,at:performance.now()});return original.call(this,point,zoom,options)};map.on('moveend',()=>window.motionTrace.moves.push({center:map.getCenter(),zoom:map.getZoom(),active:w.activeEvent.value?.id,pending:w.pendingEvent.value?.id,at:performance.now()}));},{flush:'sync'});
watch(w.activeEvent,event=>{if(!event)return;const map=w.mapRef.value;window.motionTrace.commits.push({id:event.id,zoom:map.getZoom(),error:map.latLngToContainerPoint([event.lat,event.lng]).distanceTo(map.getSize().divideBy(2)),at:performance.now()})},{flush:'sync'});
return()=>h('div',[h('div',{id:'map'}),h('output',{'data-testid':'active'},w.activeEvent.value?.id||''),h('output',{'data-testid':'pending'},w.pendingEvent.value?.id||'')]);}}).mount('#app');
</script>` }));
  await page.goto("/__guide-motion#/projects/motion");
  await expect.poll(() => page.evaluate(() => window.motion?.events.value.length)).toBe(4);
  await page.evaluate((kind) => kind === "event" ? window.motion.startEventHistory() : window.motion.startInvestigation(), kind);
  await expect(page.getByTestId("active")).toHaveText("1");
  await expect.poll(() => page.evaluate(() => window.motion.mapRef.value.getZoom())).toBe(16.5);
  await resetTrace(page);
}
async function resetTrace(page) {
  await page.evaluate(() => { window.motionTrace.flights=[];window.motionTrace.moves=[];window.motionTrace.commits=[]; });
}
async function select(page, id) {
  await page.evaluate(id => { void window.motion.view(window.motion.events.value.find(event => event.id === id)); }, id);
}
const trace = page => page.evaluate(() => window.motionTrace);

for (const kind of ["event", "survey"]) test(`${kind}: shared locations have a real context stage and only commit at the final zoom`, async ({ page }) => {
  await setup(page, kind);
  await select(page, "2");
  await expect(page.getByTestId("active")).toHaveText("2");
  const data = await trace(page);
  expect(data.flights).toHaveLength(2);
  expect(data.flights.map(f => f.zoom)).toEqual([15.75, 16.5]);
  expect(data.flights.map(f => f.options.duration)).toEqual([0.3, 0.85]);
  const context = data.moves.find(move => Math.abs(move.zoom - 15.75) < .001);
  expect(context.active).toBe("1");
  expect(context.pending).toBe("2");
  expect(data.commits).toEqual([expect.objectContaining({ id: "2", zoom: 16.5, error: 0 })]);
  await resetTrace(page);
  await select(page, "2");
  await expect(page.getByTestId("pending")).toHaveText("");
  expect((await trace(page)).flights).toHaveLength(0);
});

for (const zoom of [12, 16.75]) test(`nearby records preserve manual final zoom ${zoom}`, async ({ page }) => {
  await setup(page);
  await page.evaluate(zoom => window.motion.mapRef.value.setZoom(zoom, { animate: false }), zoom);
  await resetTrace(page);
  await select(page, "3");
  await expect(page.getByTestId("active")).toHaveText("3");
  const data = await trace(page);
  expect(data.flights.map(f => f.zoom)).toEqual([zoom - .75, zoom]);
  expect(data.commits.at(-1)).toMatchObject({ id: "3", zoom });
  expect(data.commits.at(-1).error).toBeLessThanOrEqual(1);
});

test("a distant record uses one bounded natural flight", async ({ page }) => {
  await setup(page);
  await select(page, "4");
  await expect(page.getByTestId("active")).toHaveText("4");
  const data = await trace(page);
  expect(data.flights).toHaveLength(1);
  expect(data.flights[0].zoom).toBe(16.5);
  expect(data.flights[0].options.duration).toBeGreaterThanOrEqual(.85);
  expect(data.flights[0].options.duration).toBeLessThanOrEqual(1.4);
  expect(data.commits.at(-1).error).toBeLessThanOrEqual(1);
});

test("minimum zoom skips an ineffective context stage without replaying a shared location", async ({ page }) => {
  await setup(page);
  await page.evaluate(() => window.motion.mapRef.value.setMinZoom(16.5));
  await resetTrace(page);
  await select(page, "2");
  await expect(page.getByTestId("active")).toHaveText("2");
  expect((await trace(page)).flights).toHaveLength(0);
});

for (const mode of ["reduce", "3d"]) test(`${mode} keeps direct synchronization without a context stage`, async ({ page }) => {
  if (mode === "reduce") await page.emulateMedia({ reducedMotion: "reduce" });
  await setup(page);
  if (mode === "3d") await page.evaluate(() => { window.motion.terrainMode.value="3d"; });
  await select(page, "3");
  await expect(page.getByTestId("active")).toHaveText("3");
  const data = await trace(page);
  expect(data.flights).toHaveLength(1);
  expect(data.flights[0].options.animate).toBe(false);
  expect(data.commits.at(-1)).toMatchObject({ id: "3", zoom: 16.5 });
});

test("rapid changes discard the old context and only commit the latest record", async ({ page }) => {
  await setup(page);
  await select(page, "2");
  await expect.poll(() => page.evaluate(() => window.motionTrace.flights.length)).toBe(1);
  await select(page, "3");
  await expect(page.getByTestId("active")).toHaveText("3");
  expect((await trace(page)).commits.map(commit => commit.id)).toEqual(["3"]);
});

test("closing during context cancels both stages and cannot reopen the Reader", async ({ page }) => {
  await setup(page);
  await select(page, "2");
  await expect.poll(() => page.evaluate(() => window.motionTrace.flights.length)).toBe(1);
  await page.evaluate(() => window.motion.closeReader());
  await page.evaluate(() => new Promise(resolve => { const start=performance.now();function frame(){if(performance.now()-start<500)requestAnimationFrame(frame);else resolve();}requestAnimationFrame(frame); }));
  await expect(page.getByTestId("active")).toHaveText("");
  await expect(page.getByTestId("pending")).toHaveText("");
  expect((await trace(page)).flights).toHaveLength(1);
  expect((await trace(page)).commits).toHaveLength(0);
});

test("a real manual wheel during context cancels the pending read instead of restarting leg two", async ({ page }) => {
  await setup(page);
  await select(page, "2");
  await expect.poll(() => page.evaluate(() => window.motionTrace.flights.length)).toBe(1);
  const box = await page.locator("#map").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 60);
  await expect(page.getByTestId("pending")).toHaveText("", { timeout: 2000 });
  await page.evaluate(() => new Promise(resolve => { const start=performance.now();function frame(){if(performance.now()-start<500)requestAnimationFrame(frame);else resolve();}requestAnimationFrame(frame); }));
  await expect(page.getByTestId("active")).toHaveText("1");
  const data = await trace(page);
  expect(data.commits).toHaveLength(0);
  expect(data.flights.filter(flight => flight.options.duration === .85)).toHaveLength(0);
});

test("an interrupted context must reach its real target before leg two", async ({ page }) => {
  await setup(page);
  await select(page, "3");
  await expect.poll(() => page.evaluate(() => window.motionTrace.flights.length)).toBe(1);
  await page.evaluate(() => window.motion.mapRef.value.setView([24.68,121.41],14,{animate:false}));
  await expect(page.getByTestId("pending")).toHaveText("", { timeout: 5000 });
  expect((await trace(page)).flights).toHaveLength(1);
  expect((await trace(page)).commits).toHaveLength(0);
  await expect(page.getByTestId("active")).toHaveText("1");
});

test("a real manual wheel during leg two cannot commit the superseded Reader", async ({ page }) => {
  await setup(page);
  await select(page, "2");
  await expect.poll(() => page.evaluate(() => window.motionTrace.flights.length)).toBe(2);
  const box = await page.locator("#map").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 60);
  await expect(page.getByTestId("pending")).toHaveText("", { timeout: 2000 });
  await page.evaluate(() => new Promise(resolve => { const start=performance.now();function frame(){if(performance.now()-start<500)requestAnimationFrame(frame);else resolve();}requestAnimationFrame(frame); }));
  await expect(page.getByTestId("active")).toHaveText("1");
  expect((await trace(page)).commits).toHaveLength(0);
});

test("a stopped context keeps the original four second arrival deadline", async ({ page }) => {
  await setup(page);
  await select(page, "2");
  await expect.poll(() => page.evaluate(() => window.motionTrace.flights.length)).toBe(1);
  const stoppedAt = await page.evaluate(() => { window.motion.mapRef.value.stop();return performance.now(); });
  await expect(page.getByTestId("pending")).toHaveText("", { timeout: 5000 });
  const elapsed = await page.evaluate(start => performance.now() - start, stoppedAt);
  expect(elapsed).toBeGreaterThan(3000);
  await expect(page.getByTestId("active")).toHaveText("1");
  const data = await trace(page);
  expect(data.flights).toHaveLength(1);
  expect(data.commits).toHaveLength(0);
});

for (const blockedMs of [4100, 3500]) test(`a real ${blockedMs}ms delayed context cannot outlive its arrival budget`, async ({ page }) => {
  await setup(page);
  await page.evaluate(blockedMs => {
    const map = window.motion.mapRef.value, original = map.flyTo;
    let blocked = false;
    map.flyTo = function (...args) {
      if (!blocked && args[2].duration === .3) {
        blocked = true;
        requestAnimationFrame(() => { const until=performance.now()+blockedMs;while(performance.now()<until){} });
      }
      return original.apply(this,args);
    };
  }, blockedMs);
  await select(page, "2");
  await expect.poll(() => page.evaluate(() => window.motionTrace.flights.length)).toBeGreaterThan(0);
  await expect(page.getByTestId("pending")).toHaveText("", { timeout: 6000 });
  await expect(page.getByTestId("active")).toHaveText("1");
  const data = await trace(page);
  if (blockedMs > 4000) expect(data.flights).toHaveLength(1);
  else {
    expect(data.flights).toHaveLength(2);
    const errors = await page.evaluate(() => new Promise(resolve => {
      const map=window.motion.mapRef.value,zoom=map.getZoom(),start=performance.now(),errors=[];
      function frame(){errors.push(Math.abs(map.getZoom()-zoom));if(performance.now()-start<500)requestAnimationFrame(frame);else resolve(errors);}requestAnimationFrame(frame);
    }));
    expect(Math.max(...errors)).toBeLessThan(.001);
  }
  expect(data.commits).toHaveLength(0);
});

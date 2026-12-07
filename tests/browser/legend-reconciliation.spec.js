import { test, expect } from "@playwright/test";

test("legend preserves same-code different ages when a viewport refresh reorders official rows", async ({ page }) => {
  const source = await (await page.request.get("/src/components/GeologyLegend.vue")).text();
  const vuePath = source.match(/from ["']([^"']*\/vue\.js[^"']*)["']/)[1];
  const warnings = [];
  page.on("console", message => {
    if (message.type() === "warning" && /Duplicate keys/.test(message.text())) warnings.push(message.text());
  });
  await page.route("**/__legend-reconciliation", route => route.fulfill({ contentType: "text/html; charset=utf-8", body: `<!doctype html><html><head><meta charset="UTF-8"></head><body><div id="app"></div><script type="module">
    import {createApp,h,reactive,nextTick} from '${vuePath}';
    import GeologyLegend from '/src/components/GeologyLegend.vue';
    const entries=[{name:'階地堆積層',code:'6060',age:'全新世'},{name:'階地堆積層',code:'6060',age:'更新世'},{name:'佳陽層',code:'1990',age:'始新世'}];
    const state=reactive({items:entries,scale:'1:50,000',loaded:true,retry(){}});
    createApp({setup:()=>()=>h(GeologyLegend,{state})}).mount('#app');
    window.refreshLegend=async()=>{state.items=[entries[2],entries[1],entries[0]];await nextTick();};
  </script></body></html>` }));
  await page.goto("/__legend-reconciliation");
  await expect(page.locator(".geology-legend li")).toHaveCount(3);
  await page.evaluate(() => window.refreshLegend());
  await expect(page.locator(".geology-legend li")).toHaveText(["佳陽層（1990）始新世", "階地堆積層（6060）更新世", "階地堆積層（6060）全新世"]);
  expect(warnings).toEqual([]);
});

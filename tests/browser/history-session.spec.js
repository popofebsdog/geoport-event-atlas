import { test, expect } from "@playwright/test";

async function setup(page) {
  const source = await (
    await page.request.get("/src/composables/useAtlasWorkspace.js")
  ).text();
  const vue = source.match(/from ["']([^"']*\/vue\.js[^"']*)["']/)[1];
  await page.route("https://**/*", (route) => route.abort());
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const records = ["event", "survey", "event", "simulation"].map(
      (kind, index) => ({
        id: String(index + 1),
        project_id: "scope",
        title: `${kind}-${index}`,
        record_kind: kind,
        occurred_at: `2026-12-0${index + 1}T01:00:00Z`,
        category: "other",
        lat: 24.67 + index * 0.01,
        lng: 121.4 + index * 0.01,
        photos: [],
      }),
    );
    return route.fulfill({
      json: {
        items:
          path === "/api/projects"
            ? [{ id: "scope", name: "隔離檢核", lat: 24.67, lng: 121.4 }]
            : path.endsWith("/events")
              ? records
              : [],
        next: null,
      },
    });
  });
  await page.route("**/__history-session", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><head><meta charset="utf-8"><style>#map{width:700px;height:400px}</style></head><body><div id="app"></div><script type="module">
    import {createApp,h} from '${vue}';
    import {useAtlasWorkspace} from '/src/composables/useAtlasWorkspace.js';
    import '/src/styles/index.css';
    createApp({setup(){const w=useAtlasWorkspace();window.historyHarness=w;return ()=>h('div',[
      h('div',{id:'map'}),
      ...Object.entries({session:w.historySession?.value??'',kind:w.activeRecordKind.value,reader:w.activeEvent.value?.record_kind||'',pending:w.pendingEvent?.value?.id||'',history:w.historyEvents?.value?.map(e=>e.record_kind).join(',')||''}).map(([name,value])=>h('output',{'data-testid':name},value)),
      ...Object.entries({'event start':()=>w.startEventHistory?.(),'investigation start':w.startInvestigation,'event kind':()=>w.setRecordKind('event'),'simulation kind':()=>w.setRecordKind('simulation'),'empty research':()=>w.setRecordKind('research'),'all parent':()=>w.setRecordKind('all'),'event parent':()=>w.setRecordKind('event'),'investigation parent':()=>w.startInvestigation(),'exit':()=>w.exitHistory?.(),'close reader':w.closeReader,'map simulation':()=>w.view(w.events.value.find(e=>e.record_kind==='simulation'))}).map(([name,click])=>h('button',{onClick:click},name))
    ]);}}).mount('#app');
    </script></body></html>`,
    }),
  );
  await page.goto("/__history-session#/projects/scope");
  await expect
    .poll(() => page.evaluate(() => window.historyHarness?.events.value.length))
    .toBe(4);
}
const output = (page, name) => page.getByTestId(name);
const visibleKinds = (page) =>
  page.evaluate(() =>
    window.historyHarness.visibleEvents.value.map(
      (record) => record.record_kind,
    ),
  );

test("event history is an isolated collection and cannot jump to a different parent or kind", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("button", { name: "event start", exact: true }).click();
  await expect(output(page, "session")).toHaveText("event");
  expect(await visibleKinds(page)).toEqual(["event", "event"]);
  await page
    .getByRole("button", { name: "investigation parent", exact: true })
    .click();
  await page
    .getByRole("button", { name: "simulation kind", exact: true })
    .click();
  await expect(output(page, "session")).toHaveText("event");
  await expect(output(page, "reader")).toHaveText("event");
  expect(await visibleKinds(page)).toEqual(["event", "event"]);
  await page.getByRole("button", { name: "close reader", exact: true }).click();
  await expect(output(page, "session")).toHaveText("");
  await expect(output(page, "kind")).toHaveText("event");
});

test("investigation keeps its session across data subclasses and an empty subclass until explicit exit", async ({
  page,
}) => {
  await setup(page);
  await page
    .getByRole("button", { name: "investigation start", exact: true })
    .click();
  await expect(output(page, "session")).toHaveText("investigation");
  await expect(output(page, "reader")).toHaveText("survey");
  await page.getByRole("button", { name: "event kind", exact: true }).click();
  await expect(output(page, "kind")).toHaveText("survey");
  await page
    .getByRole("button", { name: "simulation kind", exact: true })
    .click();
  await expect(output(page, "reader")).toHaveText("simulation");
  expect(await visibleKinds(page)).toEqual(["simulation"]);
  await page
    .getByRole("button", { name: "empty research", exact: true })
    .click();
  await expect(output(page, "reader")).toHaveText("");
  await expect(output(page, "session")).toHaveText("investigation");
  await page.getByRole("button", { name: "event parent", exact: true }).click();
  await expect(output(page, "kind")).toHaveText("research");
  await page.getByRole("button", { name: "exit", exact: true }).click();
  await expect(output(page, "session")).toHaveText("");
  await expect(output(page, "kind")).toHaveText("research");
  expect(await visibleKinds(page)).toEqual([]);
  await page.getByRole("button", { name: "all parent", exact: true }).click();
  expect(await visibleKinds(page)).toHaveLength(4);
});

test("opening a map record from All starts the matching history rather than a mixed reader", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("button", { name: "all parent", exact: true }).click();
  await page
    .getByRole("button", { name: "map simulation", exact: true })
    .click();
  await expect(output(page, "session")).toHaveText("investigation");
  await expect(output(page, "kind")).toHaveText("simulation");
  expect(await visibleKinds(page)).toEqual(["simulation"]);
});

test("investigation reads through all three stages without entering the event history", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => {
    const w = window.historyHarness;
    w.events.value.push({
      ...w.events.value[0],
      id: "research",
      record_kind: "research",
      title: "research",
      occurred_at: "2026-01-01T01:00:00Z",
    });
  });
  await page
    .getByRole("button", { name: "investigation start", exact: true })
    .click();
  await expect(output(page, "reader")).toHaveText("survey");
  await expect(output(page, "history")).toHaveText(
    "survey,simulation,research",
  );
  await page.evaluate(() => window.historyHarness.readTourEvent("4"));
  await expect(output(page, "reader")).toHaveText("simulation");
  await page.evaluate(() => window.historyHarness.readTourEvent("research"));
  await expect(output(page, "reader")).toHaveText("research");
  await page.evaluate(() => window.historyHarness.readTourEvent("1"));
  await expect(output(page, "reader")).toHaveText("research");
  await expect(output(page, "session")).toHaveText("investigation");
});

test("Reader waits for its camera target and rejects unrelated moveend and superseded reads", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => {
    const w = window.historyHarness,
      map = w.mapRef.value;
    window.readFlights = [];
    map.flyTo = (point, zoom, options) => {
      window.readFlights.push({ point, zoom, options });
      return map;
    };
    map.setView([20, 120], 10, { animate: false });
    w.startEventHistory();
  });
  await expect(output(page, "pending")).toHaveText("1");
  await expect(output(page, "reader")).toHaveText("");
  await expect
    .poll(() => page.evaluate(() => window.readFlights.length))
    .toBe(1);
  await page.evaluate(() => window.historyHarness.mapRef.value.fire("moveend"));
  await expect(output(page, "reader")).toHaveText("");
  await page.evaluate(() => window.historyHarness.readTourEvent("3"));
  await expect(output(page, "pending")).toHaveText("3");
  await expect
    .poll(() => page.evaluate(() => window.readFlights.length))
    .toBe(2);
  await page.evaluate(() => {
    const first = window.readFlights[0];
    window.historyHarness.mapRef.value.setView(first.point, first.zoom, {
      animate: false,
    });
  });
  await expect(output(page, "reader")).toHaveText("");
  await expect(output(page, "pending")).toHaveText("3");
  await page.evaluate(() => {
    const last = window.readFlights.at(-1);
    window.historyHarness.mapRef.value.setView(last.point, last.zoom, {
      animate: false,
    });
  });
  await expect(output(page, "reader")).toHaveText("event");
  await expect(output(page, "pending")).toHaveText("");
  expect(
    await page.evaluate(() => window.historyHarness.activeEvent.value.id),
  ).toBe("3");
  expect(await page.evaluate(() => window.readFlights.at(-1).zoom)).toBe(16.5);
  expect(
    await page.evaluate(() => {
      const map = window.historyHarness.mapRef.value;
      return map
        .latLngToContainerPoint(window.readFlights.at(-1).point)
        .distanceTo(map.getSize().divideBy(2));
    }),
  ).toBeLessThanOrEqual(1);
});

test("closing a pending Reader prevents a late camera completion from reopening it", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => {
    const w = window.historyHarness,
      map = w.mapRef.value;
    map.setView([20, 120], 10, { animate: false });
    map.flyTo = (point, zoom) => {
      window.cancelledFlight = { point, zoom };
      return map;
    };
    w.startEventHistory();
  });
  await expect(output(page, "pending")).toHaveText("1");
  await page.getByRole("button", { name: "close reader", exact: true }).click();
  await page.evaluate(() => {
    const { point, zoom } = window.cancelledFlight;
    window.historyHarness.mapRef.value.setView(point, zoom, { animate: false });
  });
  await expect(output(page, "reader")).toHaveText("");
  await expect(output(page, "pending")).toHaveText("");
  await expect(output(page, "session")).toHaveText("");
});

test("later history steps preserve an explicit user zoom outside the initial reading scale", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("button", { name: "event start", exact: true }).click();
  await expect(output(page, "reader")).toHaveText("event");
  expect(
    await page.evaluate(() => window.historyHarness.mapRef.value.getZoom()),
  ).toBe(16.5);
  await page.evaluate(() => {
    const w = window.historyHarness;
    w.mapRef.value.setZoom(12, { animate: false });
    w.readTourEvent("3");
  });
  await expect
    .poll(() =>
      page.evaluate(() => window.historyHarness.activeEvent.value?.id),
    )
    .toBe("3");
  expect(
    await page.evaluate(() => window.historyHarness.mapRef.value.getZoom()),
  ).toBe(12);
});


for (const [start, kind] of [["event start", "event"], ["investigation start", "survey"]]) {
  test(`${kind} history begins with a close camera, avoids replaying the same location and resets only on a new session`, async ({ page }) => {
    await setup(page);
    await page.getByRole("button", { name: start, exact: true }).click();
    await expect(output(page, "reader")).toHaveText(kind);
    expect(await page.evaluate(() => window.historyHarness.mapRef.value.getZoom())).toBe(16.5);
    const result = await page.evaluate(async () => {
      const w = window.historyHarness, map = w.mapRef.value, event = w.activeEvent.value;
      let flights = 0; const original = map.flyTo;
      map.flyTo = function(...args) { flights++; return original.apply(this, args); };
      await w.view(event);
      return { flights, pending: w.pendingEvent.value, id: w.activeEvent.value?.id,
        error: map.latLngToContainerPoint([event.lat, event.lng]).distanceTo(map.getSize().divideBy(2)) };
    });
    expect(result.flights).toBe(0);
    expect(result.pending).toBeNull();
    expect(result.error).toBeLessThanOrEqual(1);
    await page.evaluate(() => window.historyHarness.mapRef.value.setZoom(12, { animate: false }));
    await page.getByRole("button", { name: "close reader", exact: true }).click();
    await page.getByRole("button", { name: start, exact: true }).click();
    await expect(output(page, "reader")).toHaveText(kind);
    expect(await page.evaluate(() => window.historyHarness.mapRef.value.getZoom())).toBe(16.5);
  });
}

test("a closer manual reading zoom is retained on the next point", async ({ page }) => {
  await setup(page);
  await page.getByRole("button", { name: "event start", exact: true }).click();
  await expect(output(page, "reader")).toHaveText("event");
  await page.evaluate(() => { const w = window.historyHarness; w.mapRef.value.setZoom(16.75, { animate: false }); w.readTourEvent("3"); });
  await expect.poll(() => page.evaluate(() => window.historyHarness.activeEvent.value?.id)).toBe("3");
  expect(await page.evaluate(() => window.historyHarness.mapRef.value.getZoom())).toBe(16.75);
});

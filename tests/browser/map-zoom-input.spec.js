import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
const tile = await readFile(
  new URL("../fixtures/terrain-dem-fixture.png", import.meta.url),
);
async function openMap(page, kind = "project") {
  const source = await (
    await page.request.get("/src/composables/useProjectMap.js")
  ).text();
  const vue = source.match(/from ["']([^"']*\/vue\.js[^"']*)["']/)[1];
  const leaflet = source.match(/from ["']([^"']*\/leaflet\.js[^"']*)["']/)[1];
  await page.route("**/services.arcgisonline.com/**", (r) =>
    r.fulfill({ contentType: "image/png", body: tile }),
  );
  await page.route("**/tile.openstreetmap.org/**", (r) =>
    r.fulfill({ contentType: "image/png", body: tile }),
  );
  await page.route("**/__zoom-input", (r) =>
    r.fulfill({
      contentType: "text/html; charset=utf-8",
      body: `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}#map{height:650px;width:950px}</style></head><body><div id="app"></div><script type="module">
 import {ref,effectScope,createApp,h,nextTick} from '${vue}';import '/src/styles/index.css';import L from '${leaflet}';import {useProjectMap} from '/src/composables/useProjectMap.js';import RegionOverview from '/src/components/RegionOverview.vue';
 L.Control.Zoom.addInitHook(function(){window.inputZoomControl=this});const scope=effectScope();let controller,app,map;
 if('${kind}'==='project'){document.getElementById('app').innerHTML='<div id="map"></div>';scope.run(()=>controller=useProjectMap({selected:ref({id:'p',lat:24.67,lng:121.4}),selectedId:ref('p'),visibleEvents:ref([{id:'r',title:'保持原標記',lat:24.67,lng:121.4,record_kind:'event'}]),annotationDrawing:ref(false),focusedEventId:ref(''),onEvent:()=>{},onPick:()=>{},onFit:()=>controller.runCamera(m=>m.setView([23,120],8,{animate:false}))}));controller.setup();map=controller.mapRef.value;map.setView([24.67,121.4],14.25,{animate:false});}
 else {L.Map.addInitHook(function(){if(this.getContainer()?.id==='overview-map')map=this});app=createApp({render:()=>h(RegionOverview,{projects:[{id:'p',name:'保持原標記',lat:24.67,lng:121.4}],loading:false,view:{center:[24.67,121.4],zoom:14.25}})});app.mount('#app');await nextTick();}
 const result={map,L,controller,app,scope,moves:0};map.on('move',()=>result.moves++);window.inputHarness=result;
 </script></body></html>`,
    }),
  );
  await page.goto("/__zoom-input");
  await expect
    .poll(() => page.evaluate(() => !!window.inputHarness?.map))
    .toBe(true);
  await expect
    .poll(() => page.locator(".leaflet-tile-loaded").count())
    .toBeGreaterThan(0);
}
async function closeMap(page) {
  await page.evaluate(() => {
    const h = window.inputHarness;
    if (h.app) h.app.unmount();
    else {
      h.controller.destroy();
      h.scope.stop();
    }
  });
}
async function wheel(page, point, delta) {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mouseWheel",
      x: point.x,
      y: point.y,
      deltaY: delta,
      deltaX: 0,
    });
  } finally {
    await cdp.detach();
  }
}

async function overviewWheelChange(page, steps) {
  await openMap(page, "overview");
  const box = await page.locator("#overview-map").boundingBox();
  const point = {
    x: Math.round(box.x + box.width / 2),
    y: Math.round(box.y + box.height / 2),
  };
  const initial = await page.evaluate(() => {
    const h = window.inputHarness,
      map = h.map;
    h.wheelCheck = { normalized: 0, moving: false };
    map.on("movestart", () => {
      h.wheelCheck.moving = true;
    });
    map.on("moveend", () => {
      h.wheelCheck.moving = false;
    });
    map.getContainer().addEventListener(
      "wheel",
      (event) => {
        h.wheelCheck.normalized += h.L.DomEvent.getWheelDelta(event);
      },
      { capture: true },
    );
    return {
      zoom: map.getZoom(),
      normalizedUnit: h.L.DomEvent.getWheelDelta({ deltaY: -1, deltaMode: 0 }),
    };
  });
  for (const step of steps) {
    await wheel(page, point, -step / initial.normalizedUnit);
    await page.waitForTimeout(16);
  }
  const total = steps.reduce((sum, step) => sum + step, 0);
  await expect
    .poll(() => page.evaluate(() => window.inputHarness.wheelCheck.normalized))
    .toBeCloseTo(total, 6);
  const final = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const h = window.inputHarness;
        // Flush the pending input RAF, then wait for a real completed movement.
        // A range assertion during the flight could accidentally pass the old speed.
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (h.wheelCheck.moving)
              h.map.once("moveend", () => resolve(h.map.getZoom()));
            else resolve(h.map.getZoom());
          }),
        );
      }),
  );
  return final - initial.zoom;
}

test("overview: a normalized forty-pixel wheel notch stays around a quarter level", async ({
  page,
}) => {
  try {
    const change = await overviewWheelChange(page, [40]);
    console.log("OVERVIEW WHEEL CALIBRATION", { normalized: 40, change });
    expect(change).toBeGreaterThanOrEqual(0.18);
    expect(change).toBeLessThanOrEqual(0.3);
  } finally {
    await closeMap(page);
  }
});

test("overview: eight normalized micro wheel inputs stay below a tenth of a level", async ({
  page,
}) => {
  try {
    const change = await overviewWheelChange(page, Array(8).fill(1));
    console.log("OVERVIEW MICRO WHEEL CALIBRATION", {
      inputs: 8,
      normalizedEach: 1,
      change,
    });
    expect(change).toBeGreaterThan(0);
    expect(change).toBeLessThan(0.1);
  } finally {
    await closeMap(page);
  }
});

for (const kind of ["project", "overview"]) {
  test(
    kind +
      ": six rapid button inputs retain every quarter step and animate without replacing markers",
    async ({ page }) => {
      await openMap(page, kind);
      const pin = await page
        .locator(".event-pin,.map-pin")
        .first()
        .elementHandle();
      const start = await page.evaluate(() => {
        window.inputHarness.moves = 0;
        return window.inputHarness.map.getZoom();
      });
      const box = await page
        .getByRole("button", { name: "Zoom in", exact: true })
        .boundingBox();
      for (let i = 0; i < 6; i++) {
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await page.waitForTimeout(40);
      }
      await expect
        .poll(() => page.evaluate(() => window.inputHarness.map.getZoom()))
        .toBeCloseTo(start + 1.5, 6);
      expect(
        await page.evaluate(() => window.inputHarness.moves),
      ).toBeGreaterThan(6);
      expect(await pin.evaluate((n) => n.isConnected)).toBe(true);
      await closeMap(page);
    },
  );
  test(
    kind +
      ": high-frequency trusted wheel inputs and reversals preserve target and off-center cursor anchor",
    async ({ page }) => {
      await openMap(page, kind);
      const box = await page
          .locator(kind === "project" ? "#map" : "#overview-map")
          .boundingBox(),
        point = {
          x: Math.round(box.x + box.width * 0.7),
          y: Math.round(box.y + box.height * 0.35),
        };
      const initial = await page.evaluate(({ x, y }) => {
        const h = window.inputHarness,
          m = h.map,
          p = m.mouseEventToContainerPoint({ clientX: x, clientY: y }),
          anchor = m.containerPointToLatLng(p);
        const normalized = h.L.DomEvent.getWheelDelta({
            deltaY: -120,
            deltaMode: 0,
          }),
          d =
            (4 *
              Math.log(
                2 /
                  (1 +
                    Math.exp(
                      -Math.abs(
                        normalized / (m.options.wheelPxPerZoomLevel * 4),
                      ),
                    )),
              )) /
            Math.LN2,
          s = m.options.zoomSnap;
        h.anchor = { p, anchor };
        return {
          zoom: m.getZoom(),
          delta: s ? Math.ceil(d / s) * s : d,
          min: m.getMinZoom(),
          max: m.getMaxZoom(),
        };
      }, point);
      for (let i = 0; i < 6; i++) {
        await wheel(page, point, -120);
        await page.waitForTimeout(20);
      }
      for (let i = 0; i < 3; i++) {
        await wheel(page, point, 120);
        await page.waitForTimeout(20);
      }
      const expected = [
        ...Array(6).fill(initial.delta),
        ...Array(3).fill(-initial.delta),
      ].reduce(
        (zoom, delta) =>
          Math.max(initial.min, Math.min(initial.max, zoom + delta)),
        initial.zoom,
      );
      await expect
        .poll(() => page.evaluate(() => window.inputHarness.map.getZoom()))
        .toBeCloseTo(expected, 6);
      expect(
        await page.evaluate(() => {
          const h = window.inputHarness;
          return h.map
            .latLngToContainerPoint(h.anchor.anchor)
            .distanceTo(h.anchor.p);
        }),
      ).toBeLessThanOrEqual(1);
      await closeMap(page);
    },
  );
}
test("external camera and public stop cancel input intent, including one queued behind native CSS zoom", async ({
  page,
}) => {
  await openMap(page);
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await page.evaluate(() =>
    window.inputHarness.controller.runCamera((m) =>
      m.setView([23, 120], 8, { animate: false }),
    ),
  );
  await page.waitForTimeout(350);
  await expect
    .poll(() => page.evaluate(() => window.inputHarness.map.getZoom()))
    .toBe(8);
  await page.evaluate(() => {
    const h = window.inputHarness;
    return new Promise((resolve) => {
      h.map.once("zoomanim", resolve);
      h.map.zoomIn(0.25);
    });
  });
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await page.evaluate(() =>
    window.inputHarness.controller.runCamera((m) =>
      m.setView([22, 119], 9, { animate: false }),
    ),
  );
  await expect
    .poll(() => page.evaluate(() => window.inputHarness.map.getZoom()))
    .toBe(9);
  await page.waitForTimeout(350);
  expect(
    await page.evaluate(() =>
      window.inputHarness.map.getCenter().distanceTo([22, 119]),
    ),
  ).toBeLessThan(1);
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await page.evaluate(() => {
    const h = window.inputHarness;
    h.map.stop();
    h.stopped = h.map.getZoom();
  });
  await page.waitForTimeout(350);
  expect(
    await page.evaluate(() =>
      Math.abs(window.inputHarness.map.getZoom() - window.inputHarness.stopped),
    ),
  ).toBeLessThan(0.000001);
  await page.evaluate(() => {
    const map = window.inputHarness.map;
    map
      .getContainer()
      .addEventListener("wheel", () => map.stop(), { once: true });
  });
  await wheel(page, { x: 500, y: 300 }, -120);
  await page.waitForTimeout(350);
  expect(
    await page.evaluate(() =>
      Math.abs(window.inputHarness.map.getZoom() - window.inputHarness.stopped),
    ),
  ).toBeLessThan(0.000001);
  await closeMap(page);
});
test("reduced motion, limits and removal leave no late zoom work", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openMap(page);
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  expect(await page.evaluate(() => window.inputHarness.map.getZoom())).toBe(
    14.5,
  );
  await page.evaluate(() =>
    window.inputHarness.map.setView([24.67, 121.4], 19, { animate: false }),
  );
  await expect(
    page.getByRole("button", { name: "Zoom in", exact: true }),
  ).toHaveAttribute("aria-disabled", "true");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await closeMap(page);
  await page.waitForTimeout(350);
  expect(errors).toEqual([]);
});

test("mouse zoom refocuses the map for arrow panning while keyboard zoom keeps its control focus", async ({
  page,
}) => {
  await openMap(page);
  const map = page.locator("#map"),
    button = page.getByRole("button", { name: "Zoom in", exact: true });
  await button.click();
  await expect(map).toBeFocused();
  await expect
    .poll(() => page.evaluate(() => window.inputHarness.map.getZoom()))
    .toBe(14.5);
  const before = await page.evaluate(
    () => window.inputHarness.map.getCenter().lng,
  );
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() => page.evaluate(() => window.inputHarness.map.getCenter().lng))
    .toBeGreaterThan(before);
  await button.focus();
  await button.press("Enter");
  await expect
    .poll(() => page.evaluate(() => window.inputHarness.map.getZoom()))
    .toBe(14.75);
  await expect(button).toBeFocused();
  await closeMap(page);
});

test("external public pan interrupts a zoom flight without a later camera pullback", async ({
  page,
}) => {
  await openMap(page);
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  const expected = await page.evaluate(() => {
    const map = window.inputHarness.map;
    map.panBy([80, 0], { animate: false });
    return map.getCenter();
  });
  await page.waitForTimeout(350);
  expect(
    await page.evaluate(
      (point) => window.inputHarness.map.getCenter().distanceTo(point),
      expected,
    ),
  ).toBeLessThan(1);
  await closeMap(page);
});

test("six small trusted wheel inputs produce a clearly visible quarter-level change", async ({
  page,
}) => {
  await openMap(page);
  const box = await page.locator("#map").boundingBox();
  const point = {
    x: Math.round(box.x + box.width * 0.6),
    y: Math.round(box.y + box.height * 0.4),
  };
  const initial = await page.evaluate(() => window.inputHarness.map.getZoom());
  for (let i = 0; i < 6; i++) {
    await wheel(page, point, -12);
    await page.waitForTimeout(20);
  }
  await expect
    .poll(() => page.evaluate(() => window.inputHarness.map.getZoom()))
    .toBeGreaterThanOrEqual(initial + 0.25);
  await closeMap(page);
});

for (const boundary of ["min", "max"])
  test(`rapid reversal while leaving the ${boundary} boundary retains both inputs`, async ({
    page,
  }) => {
    await openMap(page);
    const start = await page.evaluate((boundary) => {
      const map = window.inputHarness.map;
      if (boundary === "min") map.setMinZoom(map.getZoom());
      else map.setMaxZoom(map.getZoom());
      return map.getZoom();
    }, boundary);
    const outward = page.getByRole("button", {
      name: boundary === "min" ? "Zoom out" : "Zoom in",
      exact: true,
    });
    const inward = page.getByRole("button", {
      name: boundary === "min" ? "Zoom in" : "Zoom out",
      exact: true,
    });
    await expect(outward).toHaveAttribute("aria-disabled", "true");
    const a = await inward.boundingBox(),
      b = await outward.boundingBox();
    await page.mouse.click(a.x + a.width / 2, a.y + a.height / 2);
    await page.waitForTimeout(40);
    const during = await page.evaluate(() => window.inputHarness.map.getZoom());
    expect(boundary === "min" ? during > start : during < start).toBe(true);
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await expect
      .poll(() => page.evaluate(() => window.inputHarness.map.getZoom()))
      .toBeCloseTo(start, 6);
    await closeMap(page);
  });

test("the native zoom control public disable and enable methods retain their meaning", async ({
  page,
}) => {
  await openMap(page);
  const before = await page.evaluate(() => {
    window.inputZoomControl.disable();
    return window.inputHarness.map.getZoom();
  });
  const button = page.getByRole("button", { name: "Zoom in", exact: true });
  await expect(button).toHaveAttribute("aria-disabled", "true");
  const box = await button.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.inputHarness.map.getZoom())).toBe(
    before,
  );
  await page.evaluate(() => window.inputZoomControl.enable());
  await button.click();
  await expect
    .poll(() => page.evaluate(() => window.inputHarness.map.getZoom()))
    .toBeCloseTo(before + 0.25, 6);
  await closeMap(page);
});

// This real-clock regression logs input cadence and frame gaps; host timing can
// change its strength. The controlled-clock attempt did not reproduce the old bug.
test("sustained trusted wheel input advances during the gesture instead of waiting for the user to stop", async ({
  page,
}) => {
  await openMap(page);
  const box = await page.locator("#map").boundingBox();
  const point = {
    x: Math.round(box.x + box.width * 0.65),
    y: Math.round(box.y + box.height * 0.4),
  };
  const initial = await page.evaluate(() => {
    const h = window.inputHarness,
      m = h.map;
    const normalized = h.L.DomEvent.getWheelDelta({
      deltaY: -12,
      deltaMode: 0,
    });
    const wheelDelta = (value) =>
      (Math.sign(value) *
        4 *
        Math.log(
          2 /
            (1 +
              Math.exp(-Math.abs(value / (m.options.wheelPxPerZoomLevel * 4)))),
        )) /
      Math.LN2;
    const delta = wheelDelta(normalized);
    // A performance gesture must not saturate the map limit: once saturated,
    // later wheel events become no-ops and would conceal animation starvation.
    const startZoom = Math.min(m.getZoom(), m.getMaxZoom() - 60 * delta - 1);
    if (startZoom < m.getMinZoom())
      throw new Error(
        "Insufficient zoom range for the sustained wheel fixture",
      );
    m.setView(m.getCenter(), startZoom, { animate: false });
    h.wheelTrace = {
      inputs: [],
      frames: [],
      running: true,
      normalizedTotal: 0,
      deltaTotal: 0,
    };
    m.getContainer().addEventListener(
      "wheel",
      (event) => {
        const trace = h.wheelTrace,
          value = h.L.DomEvent.getWheelDelta(event);
        trace.inputs.push({
          at: performance.now(),
          zoom: m.getZoom(),
          normalized: value,
        });
        trace.normalizedTotal += value;
        trace.deltaTotal += wheelDelta(value);
        // CDP ACK is not DOM delivery. Coalesced events preserve total pixels,
        // and the last delivered event establishes the true target/settle clock.
        if (Math.abs(trace.normalizedTotal - 60 * normalized) < 0.000001)
          trace.target = startZoom + trace.deltaTotal;
      },
      { capture: true },
    );
    const frame = (at) => {
      if (!h.wheelTrace.running) return;
      h.wheelTrace.frames.push({ at, zoom: m.getZoom() });
      if (
        h.wheelTrace.target !== undefined &&
        h.wheelTrace.reachedAt === undefined &&
        Math.abs(m.getZoom() - h.wheelTrace.target) < 0.000001
      )
        h.wheelTrace.reachedAt = at;
      if (h.wheelTrace.frames.length < 240) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    return { zoom: m.getZoom(), normalized };
  });
  const cdp = await page.context().newCDPSession(page);
  try {
    const deliveries = [];
    for (let i = 0; i < 60; i++) {
      deliveries.push(
        cdp.send("Input.dispatchMouseEvent", {
          type: "mouseWheel",
          x: point.x,
          y: point.y,
          deltaY: -12,
          deltaX: 0,
        }),
      );
      await new Promise((resolve) => setTimeout(resolve, 16));
    }
    await Promise.all(deliveries);
    await expect
      .poll(() =>
        page.evaluate(() => window.inputHarness.wheelTrace.normalizedTotal),
      )
      .toBeCloseTo(60 * initial.normalized, 6);
    const progress = await page.evaluate((initial) => {
      const t = window.inputHarness.wheelTrace,
        last = t.inputs.at(-1);
      const target = t.target;
      return {
        inputs: t.inputs.length,
        normalizedTotal: t.normalizedTotal,
        target,
        duration: last.at - t.inputs[0].at,
        duringRatio: (last.zoom - initial) / (target - initial),
        maxFrameGap: Math.max(
          ...t.frames.slice(1).map((f, i) => f.at - t.frames[i].at),
        ),
        frames: t.frames,
      };
    }, initial.zoom);
    const target = progress.target;
    console.log("SUSTAINED WHEEL DELIVERY", {
      inputs: progress.inputs,
      normalizedTotal: progress.normalizedTotal,
      expectedNormalized: 60 * initial.normalized,
      initial: initial.zoom,
      target,
    });
    await expect
      .poll(() => page.evaluate(() => window.inputHarness.map.getZoom()))
      .toBeCloseTo(target, 6);
    await expect
      .poll(() => page.evaluate(() => window.inputHarness.wheelTrace.reachedAt))
      .not.toBeUndefined();
    const settleMs = await page.evaluate(
      () =>
        window.inputHarness.wheelTrace.reachedAt -
        window.inputHarness.wheelTrace.inputs.at(-1).at,
    );
    const finalFrames = await page.evaluate(
      () => window.inputHarness.wheelTrace.frames,
    );
    console.log(
      "SUSTAINED WHEEL",
      JSON.stringify({ ...progress, frames: finalFrames, target, settleMs }),
    );
    expect(progress.inputs).toBeGreaterThanOrEqual(30);
    expect(progress.duringRatio).toBeGreaterThanOrEqual(0.65);
    expect(settleMs).toBeLessThan(400);
  } finally {
    await page.evaluate(() => {
      window.inputHarness.wheelTrace.running = false;
    });
    await cdp.detach();
    await closeMap(page);
  }
});

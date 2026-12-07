import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// Both runtime suites exercise the same real HTTP contract and persisted bytes.
export async function feedbackApiContract(
  base,
  { origin, token, restart = async () => base },
) {
  const headers = {
    Origin: origin,
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
  const request = async (
    path,
    method = "GET",
    body,
    status = 200,
    authorization = true,
  ) => {
    const response = await fetch(base + path, {
      method,
      headers: authorization ? headers : { ...headers, Authorization: "" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    assert.equal(
      response.status,
      status,
      `${method} ${path}: ${await response.clone().text()}`,
    );
    return response.json();
  };
  const project = await request(
    "/api/projects",
    "POST",
    { name: "資料契約測試", lat: 24, lng: 121 },
    201,
  );
  const other = await request(
    "/api/projects",
    "POST",
    { name: "其他專案", lat: 24, lng: 121 },
    201,
  );
  try {
    const path = `/api/projects/${project.id}`;
    const gifBytes = await readFile(
      new URL("../fixtures/two-frame.gif", import.meta.url),
    );
    const fields = {
      title: "無日期分析",
      description: "原說明",
      category: "survey",
      source: "原來源",
      lat: 24.1,
      lng: 121.1,
      url: "http://example.com/microtremor",
    };
    const undated = await request(
      path + "/events",
      "POST",
      {
        ...fields,
        date_precision: "none",
        occurred_at: null,
        record_kind: "simulation",
        photos: ["data:image/gif;base64," + gifBytes.toString("base64")],
      },
      201,
    );
    assert.equal(undated.occurred_at, null);
    assert.equal(undated.record_kind, "simulation");
    assert.equal(undated.date_precision, "none");
    assert.deepEqual(undated.photo_media, [{ id: undated.photos[0], mime: "image/gif" }]);
    const dated = await request(
      path + "/events",
      "POST",
      {
        ...fields,
        date_precision: "date",
        occurred_at: "2026-12-03",
        record_kind: "research",
      },
      201,
    );
    const legacy = await request(
      path + "/events",
      "POST",
      { ...fields, occurred_at: "2026-12-03T00:00:00Z" },
      201,
    );
    assert.equal(legacy.record_kind, "survey");
    assert.equal(legacy.date_precision, "datetime");
    const foreign = await request(
      `/api/projects/${other.id}/events`,
      "POST",
      { ...fields, occurred_at: "2026-12-03T00:00:00Z" },
      201,
    );
    assert.deepEqual(await request(`/api/events/${undated.id}/media`), {
      kind: "external",
      reason: "http",
      verified: true,
    });
    await request(`/api/events/${undated.id}/pdf`, "GET", undefined, 400);
    const photo = async () => {
      const response = await fetch(base + "/api/photos/" + undated.photos[0]);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("content-type"), "image/gif");
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), gifBytes);
    };
    await photo();
    const geo = { type: "Point", coordinates: [121.01, 24.01] };
    const style = {
      color: "#123456",
      opacity: 0.6,
      fillOpacity: 0.3,
      weight: 4,
      lineStyle: "dash",
      pointShape: "triangle",
      pointSize: 24,
    };
    const featureInput = (event_id) => ({
      type: "Feature",
      properties: {
        name: "關聯標註",
        description: "標註說明",
        event_id,
        style,
      },
      geometry: geo,
    });
    const created = await request(
      path + "/features",
      "POST",
      { geojson: featureInput(undated.id) },
      201,
    );
    const feature = created.items[0];
    assert.equal(feature.event_id, undated.id);
    assert.equal(feature.style.opacity, 0.6);
    assert.equal(feature.style.pointShape, "triangle");
    await request(
      path + "/features",
      "POST",
      { geojson: featureInput(foreign.id) },
      400,
    );
    await request(
      path + "/features",
      "POST",
      {
        geojson: {
          type: "FeatureCollection",
          features: [featureInput(undated.id), featureInput(foreign.id)],
        },
      },
      400,
    );
    assert.equal(
      (await request(path + "/features")).items.length,
      1,
      "invalid import must be atomic",
    );
    await request(
      `/api/features/${feature.id}`,
      "PUT",
      { name: "未授權" },
      403,
      false,
    );
    await request(`/api/features/${feature.id}`, "PUT", { geometry: geo }, 400);
    await request(
      `/api/features/${feature.id}`,
      "PUT",
      { event_id: foreign.id },
      400,
    );
    await request(
      `/api/features/${feature.id}`,
      "PUT",
      { style: { opacity: 2 } },
      400,
    );
    const renamed = await request(`/api/features/${feature.id}`, "PUT", {
      name: "編輯保留幾何",
    });
    assert.deepEqual(renamed.geometry, geo);
    assert.equal(renamed.event_id, undated.id);
    assert.deepEqual(renamed.style, feature.style);
    const renamedEvent = await request(`/api/events/${undated.id}`, "PUT", {
      title: "舊客戶端改名",
      description: "原說明",
      url: fields.url,
    });
    assert.equal(renamedEvent.occurred_at, null);
    assert.equal(renamedEvent.date_precision, "none");
    assert.equal(renamedEvent.record_kind, "simulation");
    assert.deepEqual(renamedEvent.photos, undated.photos);
    assert.equal(renamedEvent.source, fields.source);
    assert.equal(renamedEvent.category, fields.category);
    assert.equal(renamedEvent.lat, fields.lat);
    const renamedDate = await request(`/api/events/${dated.id}`, "PUT", {
      title: "純日期保留",
      description: "",
      url: "",
      occurred_at: "2026-12-03",
    });
    assert.equal(renamedDate.date_precision, "date");
    assert.equal(renamedDate.record_kind, "research");
    await request(
      `/api/events/${dated.id}`,
      "PUT",
      { title: "非法變更", description: "", date_precision: "none" },
      400,
    );
    await request(
      `/api/events/${dated.id}`,
      "PUT",
      {
        title: "不可借用照片",
        description: "",
        occurred_at: "2026-12-03",
        photos: undated.photos,
      },
      400,
    );
    base = await restart();
    await photo();
    const items = (await request(path + "/events")).items;
    assert.equal(items.at(-1).id, undated.id);
    assert.equal(items.at(-1).occurred_at, null);
    assert.deepEqual(items.at(-1).photo_media, undated.photo_media);
    assert.deepEqual((await request(path + "/features")).items[0], renamed);
    await request(`/api/events/${undated.id}`, "DELETE");
    assert.equal((await request(path + "/features")).items[0].event_id, null);
    assert.equal(
      (await fetch(base + "/api/photos/" + undated.photos[0])).status,
      404,
    );
  } finally {
    await request(`/api/projects/${project.id}`, "DELETE");
    await request(`/api/projects/${other.id}`, "DELETE");
  }
}

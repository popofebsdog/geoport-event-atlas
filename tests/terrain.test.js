import test from "node:test";
import assert from "node:assert/strict";
import * as terrain from "../src/lib/terrain.js";

test("terrain style uses a real Terrarium DEM with geographic imagery and no exaggerated elevation", () => {
  assert.equal(typeof terrain.terrainStyle, "function");
  const style = terrain.terrainStyle("satellite");
  assert.deepEqual(style.terrain, { source: "terrain-dem", exaggeration: 1 });
  assert.equal(style.sources["terrain-dem"].type, "raster-dem");
  assert.equal(style.sources["terrain-dem"].encoding, "terrarium");
  assert.match(style.sources["terrain-dem"].tiles[0], /^https:\/\/s3.amazonaws.com\/elevation-tiles-prod\/terrarium\//);
  assert.match(style.sources.imagery.tiles[0], /World_Imagery/);
  assert.match(terrain.terrainStyle("basic").sources.imagery.tiles[0], /tile.openstreetmap.org/);
  assert.match(style.sources["terrain-dem"].attribution, /USGS|Geological Survey/);
});

test("terrain records use inherited or explicit WGS84 locations and the same category shapes", () => {
  assert.equal(typeof terrain.terrainRecords, "function");
  const project = { lat: 24, lng: 121 };
  const rows = [{ id: "a", title: "現調", category: "survey" }, { id: "b", title: "模擬", record_kind: "simulation", lat: 24.1, lng: 121.1 }];
  const result = terrain.terrainRecords(rows, project, "b");
  assert.deepEqual(result.features.map(row => row.geometry.coordinates), [[121, 24], [121.1, 24.1]]);
  assert.equal(result.features[0].properties.shape, "square");
  assert.equal(result.features[1].properties.shape, "diamond");
  assert.equal(result.features[1].properties.focused, true);
  assert.equal(terrain.terrainRecords([{ id: "bad", lat: NaN, lng: 181 }], project).features.length, 0);
});

test("terrain annotations retain polygon holes and every supported point, line and fill style", () => {
  assert.equal(typeof terrain.terrainAnnotations, "function");
  const geometry = { type: "Polygon", coordinates: [[[121,24],[122,24],[122,25],[121,24]],[[121.2,24.2],[121.4,24.2],[121.3,24.3],[121.2,24.2]]] };
  const source = [{ id: "polygon", name: "內環", description: "", geometry, style: { color: "#ff0000", opacity: 0.4, fillColor: "#0000ff", fillOpacity: 0.3, lineStyle: "dot" } }];
  const result = terrain.terrainAnnotations(source);
  assert.deepEqual(result.features[0].geometry, geometry);
  assert.equal(result.features[0].properties.opacity, 0.4);
  assert.equal(result.features[0].properties.lineStyle, "dot");
  assert.equal(result.features[0].properties.fillOpacity, 0.3);
  assert.deepEqual(source[0].style, { color: "#ff0000", opacity: 0.4, fillColor: "#0000ff", fillOpacity: 0.3, lineStyle: "dot" });
});

test("terrain camera preserves ground scale between Leaflet 256 and MapLibre 512 pixel worlds", () => {
  assert.equal(typeof terrain.terrainCamera, "function");
  const leaflet = { getCenter: () => ({ lat: 24.67, lng: 121.4 }), getZoom: () => 13.5 };
  assert.deepEqual(terrain.terrainCamera(leaflet), { center: [121.4, 24.67], zoom: 12.5 });
});

test("overview terrain keeps project identities and names without classifying them as event records", () => {
  assert.equal(typeof terrain.terrainProjects, "function");
  const projects = [
    { id: "region-a", name: "地區甲", lat: 24.67, lng: 121.4 },
    { id: "region-b", name: "地區乙", lat: 24.68, lng: 121.41 },
    { id: "bad", name: "無效位置", lat: NaN, lng: 181 },
  ];
  const data = terrain.terrainProjects(projects);
  assert.equal(data.type, "FeatureCollection");
  assert.deepEqual(data.features.map(row => row.properties.id), ["region-a", "region-b"]);
  assert.deepEqual(data.features.map(row => row.properties.name), ["地區甲", "地區乙"]);
  assert.deepEqual(data.features[0].geometry.coordinates, [121.4, 24.67]);
  assert.equal(data.features[0].properties.shape, "circle");
  assert.equal(data.features[0].properties.color, "#1967d2");
  assert.equal(data.features[0].properties.kind, undefined);
  assert.deepEqual(terrain.terrainProjects([]).features, []);
  assert.equal(projects[0].title, undefined);
});

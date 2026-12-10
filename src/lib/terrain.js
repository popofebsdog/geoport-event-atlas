import { recordVisual } from "./timeline.js";
import { normalizeAnnotationStyle } from "../../shared/annotations.js";

export const DEM_SOURCE = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
export function terrainStyle(baseMap = "satellite") {
  return {
    version: 8,
    sources: {
      imagery: {
        type: "raster", tileSize: 256, maxzoom: 19,
        tiles: [baseMap === "basic" ? "https://tile.openstreetmap.org/{z}/{x}/{y}.png" : "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
        attribution: baseMap === "basic" ? '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' : 'Esri, Vantor, Earthstar Geographics, GIS User Community',
      },
      "terrain-dem": {
        type: "raster-dem", tiles: [DEM_SOURCE], tileSize: 256, encoding: "terrarium", maxzoom: 15,
        attribution: '<a href="https://registry.opendata.aws/terrain-tiles/">Mapzen / AWS Terrain Tiles</a>; SRTM data courtesy of the U.S. Geological Survey (USGS)',
      },
    },
    layers: [{ id: "imagery", type: "raster", source: "imagery" }],
    terrain: { source: "terrain-dem", exaggeration: 1 },
  };
}

export function terrainRecords(events, project, focusedEventId) {
  return { type: "FeatureCollection", features: events.flatMap(event => {
    const lat = event.lat ?? project?.lat, lng = event.lng ?? project?.lng;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 85 || Math.abs(lng) > 180) return [];
    const visual = recordVisual(event);
    return [{ type: "Feature", geometry: { type: "Point", coordinates: [lng, lat] }, properties: { id: event.id, name: event.title, ...visual, icon: `record-${visual.kind}`, focused: event.id === focusedEventId } }];
  }) };
}

export function terrainProjects(projects) {
  return { type: "FeatureCollection", features: projects.flatMap(project => {
    const { lat, lng } = project;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 85 || Math.abs(lng) > 180) return [];
    return [{ type: "Feature", geometry: { type: "Point", coordinates: [lng, lat] },
      properties: { id: project.id, name: project.name, shape: "circle", color: "#1967d2", icon: "project", focused: false } }];
  }) };
}

export function terrainAnnotations(features) {
  return { type: "FeatureCollection", features: features.map((feature, index) => ({
    type: "Feature", geometry: feature.geometry,
    properties: { id: feature.id, name: feature.name, ...normalizeAnnotationStyle(feature.style ?? undefined), icon: `annotation-${feature.id ?? index}` },
  })) };
}

export function terrainCamera(map) {
  const { lat, lng } = map.getCenter();
  return { center: [lng, lat], zoom: map.getZoom() - 1 };
}

function symbolImage(shape, style) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const context = canvas.getContext("2d"), radius = 23;
  context.beginPath();
  if (shape === "circle") context.arc(32, 32, radius, 0, 2 * Math.PI);
  else if (shape === "square") context.rect(9, 9, 46, 46);
  else {
    const points = shape === "triangle" ? [[32,7],[57,55],[7,55]] : [[32,6],[58,32],[32,58],[6,32]];
    points.forEach(([x,y], index) => index ? context.lineTo(x,y) : context.moveTo(x,y));
    context.closePath();
  }
  context.fillStyle = style.fillColor; context.globalAlpha = style.fillOpacity; context.fill();
  context.strokeStyle = style.color; context.globalAlpha = style.opacity; context.lineWidth = style.weight * 2; context.stroke();
  return context.getImageData(0, 0, 64, 64);
}

export function updateTerrainLayers(map, records, annotations) {
  const image = (name, shape, style) => {
    const pixels = symbolImage(shape, style);
    if (map.hasImage(name)) map.updateImage(name, pixels); else map.addImage(name, pixels);
  };
  for (const record of records.features) image(record.properties.icon, record.properties.shape, { color: "#ffffff", weight: 2, opacity: 1, fillColor: record.properties.color, fillOpacity: 1 });
  for (const annotation of annotations.features) if (annotation.geometry.type === "Point") image(annotation.properties.icon, annotation.properties.pointShape, annotation.properties);
  for (const [id, data] of [["records", records], ["annotations", annotations]]) {
    if (map.getSource(id)) map.getSource(id).setData(data);
    else map.addSource(id, { type: "geojson", data });
  }
  if (map.getLayer("records")) return;
  map.addLayer({ id: "annotation-fill", type: "fill", source: "annotations", filter: ["==", "$type", "Polygon"], paint: { "fill-color": ["get", "fillColor"], "fill-opacity": ["get", "fillOpacity"] } });
  for (const lineStyle of ["solid", "dash", "dot"]) map.addLayer({ id: `annotation-line-${lineStyle}`, type: "line", source: "annotations", filter: ["all", ["in", "$type", "LineString", "Polygon"], ["==", "lineStyle", lineStyle]], paint: { "line-color": ["get", "color"], "line-width": ["get", "weight"], "line-opacity": ["get", "opacity"], ...(lineStyle === "solid" ? {} : { "line-dasharray": lineStyle === "dash" ? [4,2] : [1,2] }) } });
  map.addLayer({ id: "annotation-point", type: "symbol", source: "annotations", filter: ["==", "$type", "Point"], layout: { "icon-image": ["get", "icon"], "icon-size": ["/", ["get", "pointSize"], 64], "icon-allow-overlap": true } });
  map.addLayer({ id: "records", type: "symbol", source: "records", layout: { "icon-image": ["get", "icon"], "icon-size": ["case", ["get", "focused"], 0.65, 0.5], "icon-allow-overlap": true } });
}

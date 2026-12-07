import { ref } from "vue";
import { api } from "../services/api";
import L from "leaflet";
import { EXTERNAL_LAYERS } from "../config/externalLayers";
import { createBaseLayers, changeBaseLayer } from "../lib/mapControls";
import "../styles/cleavage-layer.css";

export function useMapLayers() {
  const baseMap = ref("satellite");
  const externalLayers = ref(
    EXTERNAL_LAYERS.map((definition) => ({
      ...definition,
      enabled: false,
      loading: false,
      error: "",
      opacity: definition.opacity ?? 0.65,
      ...(definition.id === "cleavage"
        ? { data: { loaded: false, count: 0 } }
        : {}),
      ...(definition.id === "geology"
        ? {
            legend: {
              items: [],
              loading: false,
              error: "",
              loaded: false,
              scale: definition.scale,
              sourceUrl: definition.sourceUrl,
              retry: () => loadLegend(),
            },
          }
        : {}),
    })),
  );
  let map,
    basemaps,
    legendTimer,
    legendGeneration = 0;
  let cleavageTimer,
    cleavageRequest,
    cleavageGeneration = 0;
  const cleavageMarkers = new Map();
  function clearCleavagePoints() {
    for (const marker of cleavageMarkers.values()) marker.unbindTooltip();
    overlays.get("cleavage")?.clearLayers();
    cleavageMarkers.clear();
  }
  function cancelCleavage(clear = true) {
    clearTimeout(cleavageTimer);
    cleavageTimer = null;
    cleavageGeneration++;
    cleavageRequest?.abort();
    cleavageRequest = null;
    const state = externalLayers.value.find((item) => item.id === "cleavage");
    if (state) {
      state.loading = false;
      state.data.loaded = false;
      state.data.count = 0;
    }
    if (clear) clearCleavagePoints();
  }
  function invalidateCleavage() {
    // Known points keep their true geographic locations during a viewport
    // update. Hide the old viewport count and abort only the outdated query.
    cancelCleavage(false);
  }
  function scheduleCleavage() {
    invalidateCleavage();
    if (externalLayers.value.find((item) => item.id === "cleavage")?.enabled)
      cleavageTimer = setTimeout(loadCleavage, 300);
  }
  function reconcileCleavage(features, opacity) {
    const layer = overlays.get("cleavage");
    const next = new Map(
      features.map((feature) => [
        `D303:${feature.geometry.coordinates.join(",")}:${feature.properties.direction}:${feature.properties.angle}`,
        feature,
      ]),
    );
    for (const [id, marker] of cleavageMarkers)
      if (!next.has(id)) {
        marker.unbindTooltip();
        layer.removeLayer(marker);
        cleavageMarkers.delete(id);
      }
    for (const [id, feature] of next)
      if (!cleavageMarkers.has(id)) {
        const marker = cleavageMarker(feature, opacity);
        cleavageMarkers.set(id, marker);
        layer.addLayer(marker);
      }
  }
  function cleavageMarker(feature, opacity) {
    const { direction, angle } = feature.properties;
    const icon = document.createElement("span");
    icon.className = "cleavage-symbol";
    icon.dataset.direction = String(direction);
    icon.textContent = `葉 ${angle}°`;
    const label = `劈理（葉理）位態 D303；Direct ${direction}°；Angle ${angle}°（官方原始角度，未推定走向或傾向）`;
    const tooltip = document.createElement("span");
    tooltip.textContent = label;
    return L.marker(
      [feature.geometry.coordinates[1], feature.geometry.coordinates[0]],
      {
        pane: "cleavage-data",
        opacity,
        title: label,
        bubblingMouseEvents: false,
        icon: L.divIcon({
          className: "cleavage-marker",
          html: icon,
          iconSize: [54, 26],
          iconAnchor: [27, 13],
        }),
      },
    ).bindTooltip(tooltip);
  }
  async function loadCleavage() {
    const state = externalLayers.value.find((item) => item.id === "cleavage");
    if (!map || !state?.enabled) return;
    invalidateCleavage();
    const generation = cleavageGeneration,
      instance = map;
    const request = new AbortController();
    cleavageRequest = request;
    const bounds = instance.getBounds();
    state.loading = true;
    state.error = "";
    try {
      if (
        bounds.getEast() - bounds.getWest() > 1 ||
        bounds.getNorth() - bounds.getSouth() > 1
      )
        throw new Error("劈理查詢視窗過大，請放大地圖至經緯度一度以內再載入。");
      const query = new URLSearchParams({
        west: bounds.getWest(),
        south: bounds.getSouth(),
        east: bounds.getEast(),
        north: bounds.getNorth(),
      });
      const result = await api(`/geology/cleavage?${query}`, {
        signal: request.signal,
      });
      if (
        map !== instance ||
        generation !== cleavageGeneration ||
        !state.enabled
      )
        return;
      if (
        result.type !== "FeatureCollection" ||
        !Array.isArray(result.features) ||
        result.features.length > 4096
      )
        throw new Error("劈理來源格式或筆數不符，請縮小範圍後重試。");
      const features = result.features.filter((feature) => {
        const coordinates = feature?.geometry?.coordinates,
          properties = feature?.properties;
        return (
          feature?.geometry?.type === "Point" &&
          properties?.code === "D303" &&
          Array.isArray(coordinates) &&
          coordinates.length >= 2 &&
          Number.isFinite(coordinates[0]) &&
          Math.abs(coordinates[0]) <= 180 &&
          Number.isFinite(coordinates[1]) &&
          Math.abs(coordinates[1]) <= 90 &&
          Number.isFinite(properties.direction) &&
          properties.direction >= 0 &&
          properties.direction <= 360 &&
          Number.isFinite(properties.angle) &&
          properties.angle >= 0 &&
          properties.angle <= 90
        );
      });
      reconcileCleavage(features, state.opacity);
      state.data.loaded = true;
      state.data.count = cleavageMarkers.size;
      if (result.scale) state.scale = result.scale;
    } catch (error) {
      if (
        map !== instance ||
        generation !== cleavageGeneration ||
        !state.enabled
      )
        return;
      clearCleavagePoints();
      state.error = ["AbortError", "TimeoutError"].includes(error.name)
        ? "劈理（葉理）位態載入逾時，請重試。"
        : error.message || "劈理來源暫時無法載入，請重試。";
    } finally {
      if (
        map === instance &&
        generation === cleavageGeneration &&
        state.enabled
      ) {
        state.loading = false;
        cleavageRequest = null;
      }
    }
  }
  function cancelLegend() {
    clearTimeout(legendTimer);
    legendTimer = null;
    legendGeneration++;
    const state = externalLayers.value.find((item) => item.id === "geology");
    if (state?.legend) state.legend.loading = false;
  }
  function scheduleLegend() {
    cancelLegend();
    if (!externalLayers.value.find((item) => item.id === "geology")?.enabled)
      return;
    legendTimer = setTimeout(loadLegend, 300);
  }
  async function loadLegend() {
    const state = externalLayers.value.find((item) => item.id === "geology");
    if (!map || !state?.enabled) return;
    const generation = ++legendGeneration,
      instance = map;
    const bounds = instance.getBounds();
    // Leaflet can wrap past the dateline; Taiwan's fixed source never needs
    // a longitude outside the valid WGS84 interval.
    const query = new URLSearchParams({
      west: Math.max(-180, bounds.getWest()),
      south: Math.max(-90, bounds.getSouth()),
      east: Math.min(180, bounds.getEast()),
      north: Math.min(90, bounds.getNorth()),
    });
    const legend = state.legend;
    legend.loading = true;
    legend.error = "";
    legend.items = [];
    legend.loaded = false;
    try {
      const result = await api(`/geology/legend?${query}`);
      if (map !== instance || generation !== legendGeneration || !state.enabled)
        return;
      legend.items = result.items;
      legend.scale = result.scale;
      legend.sourceUrl = result.sourceUrl;
      legend.loaded = true;
    } catch (error) {
      if (map !== instance || generation !== legendGeneration || !state.enabled)
        return;
      legend.error = error.message || "地層圖例暫時無法取得。";
    } finally {
      if (map === instance && generation === legendGeneration && state.enabled)
        legend.loading = false;
    }
  }
  const overlays = new Map(),
    timers = new Map();
  function clearTimer(id) {
    clearTimeout(timers.get(id));
    timers.delete(id);
  }
  function beginLoading(state) {
    clearTimer(state.id);
    state.loading = true;
    state.error = "";
    timers.set(
      state.id,
      setTimeout(() => {
        if (state.enabled && state.loading) {
          state.loading = false;
          state.error = `${state.name}載入逾時，可重試或關閉此圖層。`;
        }
      }, 15000),
    );
  }
  function attach(instance) {
    map = instance;
    basemaps = createBaseLayers(map);
    baseMap.value = "satellite";
    const pane = map.createPane("external-data");
    pane.style.zIndex = "300";
    pane.style.pointerEvents = "none";
    map.on("moveend", scheduleLegend);
    const symbols = map.createPane("cleavage-data");
    symbols.style.zIndex = "450";
    symbols.style.pointerEvents = "none";
    map.on("movestart", invalidateCleavage);
    map.on("moveend", scheduleCleavage);
  }
  function setBaseMap(kind) {
    if (!basemaps?.[kind]) return;
    changeBaseLayer(map, basemaps, kind);
    baseMap.value = kind;
  }
  function makeLayer(state) {
    const { params = {}, url, type } = state;
    const options = {
      ...params,
      pane: "external-data",
      opacity: state.opacity,
      attribution: state.attribution,
      maxZoom: 19,
      updateWhenZooming: false,
      updateWhenIdle: true,
      crossOrigin: false,
    };
    if (type === "wms")
      options.crs =
        params.crs === "EPSG:4326" ? L.CRS.EPSG4326 : L.CRS.EPSG3857;
    const layer =
      type === "wms"
        ? L.tileLayer.wms(url, options)
        : L.tileLayer(url, options);
    let failed = false;
    layer.on("loading", () => {
      if (!state.enabled) return;
      failed = false;
      beginLoading(state);
    });
    layer.on("tileerror", () => {
      if (state.enabled) {
        failed = true;
        state.error = `${state.name}部分圖資無法載入，可重試或關閉此圖層。`;
      }
    });
    layer.on("load", () => {
      if (state.enabled) {
        state.loading = false;
        if (!failed) state.error = "";
      }
      clearTimer(state.id);
    });
    return layer;
  }
  function toggleExternalLayer(id, enabled) {
    const state = externalLayers.value.find((item) => item.id === id);
    if (!state || !map) return;
    state.enabled = !!enabled;
    state.error = "";
    clearTimer(id);
    if (id === "cleavage") {
      if (state.enabled) {
        if (!overlays.has(id)) overlays.set(id, L.layerGroup().addTo(map));
        else overlays.get(id).addTo(map);
        loadCleavage();
      } else {
        cancelCleavage();
        overlays.get(id)?.remove();
      }
      return;
    }
    let layer = overlays.get(id);
    if (state.enabled) {
      if (!layer) {
        layer = makeLayer(state);
        overlays.set(id, layer);
      }
      beginLoading(state);
      layer.addTo(map);
      if (id === "geology") loadLegend();
    } else {
      state.loading = false;
      layer?.remove();
      if (id === "geology") cancelLegend();
    }
  }
  function setExternalOpacity(id, value) {
    const state = externalLayers.value.find((item) => item.id === id),
      opacity = Number(value);
    if (!state || !Number.isFinite(opacity)) return;
    state.opacity = Math.min(1, Math.max(0, opacity));
    if (id === "cleavage")
      overlays.get(id)?.eachLayer((layer) => layer.setOpacity(state.opacity));
    else overlays.get(id)?.setOpacity(state.opacity);
  }
  function retryExternalLayer(id) {
    const state = externalLayers.value.find((item) => item.id === id),
      layer = overlays.get(id);
    if (!state?.enabled || !layer) return;
    if (id === "cleavage") {
      loadCleavage();
      return;
    }
    beginLoading(state);
    layer.redraw();
  }
  function detach() {
    cancelLegend();
    cancelCleavage();
    map?.off("moveend", scheduleLegend);
    map?.off("movestart", invalidateCleavage);
    map?.off("moveend", scheduleCleavage);
    for (const id of timers.keys()) clearTimer(id);
    for (const layer of overlays.values()) {
      layer.off();
      layer.remove();
    }
    overlays.clear();
    for (const state of externalLayers.value) {
      state.enabled = false;
      state.loading = false;
      state.error = "";
      if (state.legend) {
        state.legend.items = [];
        state.legend.error = "";
        state.legend.loaded = false;
      }
    }
    map = null;
    basemaps = null;
  }
  return {
    baseMap,
    externalLayers,
    attach,
    detach,
    setBaseMap,
    toggleExternalLayer,
    setExternalOpacity,
    retryExternalLayer,
  };
}

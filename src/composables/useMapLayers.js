import { ref } from "vue";
import { api } from "../services/api";
import L from "leaflet";
import { EXTERNAL_LAYERS } from "../config/externalLayers";
import { createBaseLayers, changeBaseLayer } from "../lib/mapControls";

export function useMapLayers() {
  const baseMap = ref("satellite");
  const externalLayers = ref(
    EXTERNAL_LAYERS.map((definition) => ({
      ...definition,
      enabled: false,
      loading: false,
      error: "",
      opacity: definition.opacity ?? 0.65,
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
    overlays.get(id)?.setOpacity(state.opacity);
  }
  function retryExternalLayer(id) {
    const state = externalLayers.value.find((item) => item.id === id),
      layer = overlays.get(id);
    if (!state?.enabled || !layer) return;
    beginLoading(state);
    layer.redraw();
  }
  function detach() {
    cancelLegend();
    map?.off("moveend", scheduleLegend);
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

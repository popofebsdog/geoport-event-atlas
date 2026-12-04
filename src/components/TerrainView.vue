<script setup>
import { onMounted, onBeforeUnmount, ref, watch } from "vue";
import { terrainStyle, terrainRecords, terrainAnnotations, terrainCamera, updateTerrainLayers } from "../lib/terrain.js";
import "maplibre-gl/dist/maplibre-gl.css";
import terrainWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";

const props = defineProps({ map: { type: Object, required: true }, project: Object, events: { type: Array, default: () => [] }, features: { type: Array, default: () => [] }, focusedEventId: String, baseMap: { type: String, default: "satellite" } });
const emit = defineEmits(["select", "exit", "ready"]);
const canvas = ref(null), state = ref("loading");
let scene, library, popup, observer, timer, disposed = false, loaded = false, syncing = false, announced = false;

function disposeScene() {
  clearTimeout(timer); observer?.disconnect();
  props.map.off("moveend", fromLeaflet);
  popup?.remove(); popup = null;
  if (scene) { const current = scene; scene = null; current.remove(); }
}
function fail(reason = "error") {
  if (disposed) return;
  state.value = reason; disposeScene();
}
function fromLeaflet() {
  if (!scene || syncing) return;
  const camera = terrainCamera(props.map), center = scene.getCenter();
  if (Math.abs(center.lng - camera.center[0]) + Math.abs(center.lat - camera.center[1]) < 0.000001 && Math.abs(scene.getZoom() - camera.zoom) < 0.001) return;
  syncing = true;
  try { scene.jumpTo(camera); } finally { syncing = false; }
}
function toLeaflet() {
  if (!scene || syncing) return;
  const center = scene.getCenter(), current = props.map.getCenter(), zoom = scene.getZoom() + 1;
  if (Math.abs(center.lng - current.lng) + Math.abs(center.lat - current.lat) < 0.000001 && Math.abs(props.map.getZoom() - zoom) < 0.001) return;
  syncing = true;
  try { props.map.setView([center.lat, center.lng], zoom, { animate: false }); } finally { syncing = false; }
}
function showRecords(events, coordinates) {
  popup?.remove();
  if (!scene || !events.length) return;
  const content = document.createElement("div");
  for (const event of events) {
    const button = document.createElement("button");
    button.type = "button"; button.className = "terrain-record-link";
    button.textContent = event.title; button.setAttribute("aria-label", `閱讀事件：${event.title}`);
    button.addEventListener("click", () => emit("select", event)); content.append(button);
  }
  popup = new library.Popup({ closeButton: false, closeOnClick: false, offset: 18 }).setLngLat(coordinates).setDOMContent(content).addTo(scene);
}
function syncData() {
  if (!scene || !loaded) return;
  const records = terrainRecords(props.events, props.project, props.focusedEventId);
  updateTerrainLayers(scene, records, terrainAnnotations(props.features));
  const record = records.features.find(feature => feature.properties.id === props.focusedEventId), selected = props.events.find(event => event.id === props.focusedEventId);
  if (record && selected) showRecords([selected], record.geometry.coordinates); else { popup?.remove(); popup = null; }
}
function checkReady() {
  if (!scene || !loaded || state.value !== "loading") return;
  const elevation = scene.queryTerrainElevation(scene.getCenter());
  if (Number.isFinite(elevation) && scene.isSourceLoaded("terrain-dem") && scene.isSourceLoaded("imagery")) {
    clearTimeout(timer); state.value = "ready";
    if (!announced) { announced = true; emit("ready", scene); }
  }
}
onMounted(async () => {
  const probe = document.createElement("canvas");
  let context;
  try { context = probe.getContext("webgl2"); } catch { /* Unsupported device. */ }
  if (!context) { state.value = "unsupported"; return; }
  context.getExtension("WEBGL_lose_context")?.loseContext();
  timer = setTimeout(() => fail("timeout"), 15000);
  try {
    library = await import("maplibre-gl");
    if (disposed || state.value !== "loading") return;
    library.setWorkerUrl(terrainWorkerUrl);
    scene = new library.Map({ container: canvas.value, style: terrainStyle(props.baseMap), ...terrainCamera(props.map), pitch: 55, maxPitch: 75, minZoom: 0, maxZoom: 18, renderWorldCopies: false, attributionControl: { compact: true }, canvasContextAttributes: { preserveDrawingBuffer: true } });
    scene.addControl(new library.NavigationControl({ visualizePitch: true }), "bottom-left");
    scene.addControl(new library.ScaleControl({ maxWidth: 160, unit: "metric" }), "bottom-left");
    scene.on("error", () => fail());
    scene.on("sourcedata", checkReady);
    scene.on("sourcedataloading", event => {
      if (["terrain-dem", "imagery"].includes(event.sourceId) && state.value === "ready") {
        state.value = "loading"; timer = setTimeout(() => fail("timeout"), 15000);
      }
    });
    scene.on("moveend", toLeaflet);
    scene.on("load", () => {
      if (!scene || disposed) return;
      loaded = true; syncData(); checkReady();
      scene.on("click", "records", event => {
        const ids = new Set(event.features.map(feature => feature.properties.id)), rows = props.events.filter(row => ids.has(row.id));
        if (rows.length === 1) emit("select", rows[0]);
        else if (rows.length) showRecords(rows, event.features[0].geometry.coordinates);
      });
    });
    observer = new ResizeObserver(() => scene?.resize()); observer.observe(canvas.value);
    props.map.on("moveend", fromLeaflet);
  } catch { fail(); }
});
watch(() => [props.events, props.features, props.focusedEventId, props.project], syncData, { deep: true });
watch(() => props.baseMap, value => {
  if (!scene?.getSource("imagery")) return;
  scene.removeLayer("imagery"); scene.removeSource("imagery");
  scene.addSource("imagery", terrainStyle(value).sources.imagery);
  scene.addLayer({ id: "imagery", type: "raster", source: "imagery" }, scene.getLayer("annotation-fill") ? "annotation-fill" : undefined);
});
onBeforeUnmount(() => { disposed = true; disposeScene(); });
</script>

<template>
  <section class="terrain-view" aria-label="3D 地形" :data-terrain-state="state">
    <div ref="canvas" class="terrain-canvas" aria-label="可旋轉與傾斜的地形地圖"></div>
    <div class="terrain-status" role="status">
      <p v-if="state === 'unsupported'">此裝置不支援 3D 地形所需的 WebGL</p>
      <p v-else-if="state === 'timeout'">地形載入逾時，請返回 2D 地圖</p>
      <p v-else-if="state === 'error'">地形或影像來源無法載入，請返回 2D 地圖</p>
      <p v-else-if="state === 'loading'">正在載入 3D 地形與影像…</p>
      <details v-else><summary>3D 地形 · 來源與限制</summary><p>AWS / Mapzen Terrain Tiles，臺灣採 USGS SRTM 約 30 公尺資料。僅供地形閱讀，不作現況或測量判定；衛星影像與事件日期可能不同。</p><p>按住 Ctrl 或滑鼠右鍵拖曳可旋轉與傾斜，雙指可平移及縮放。</p></details>
      <button type="button" @click="emit('exit')">返回 2D 地圖</button>
    </div>
    <ul v-if="state === 'ready'" class="terrain-keyboard-records" aria-label="3D 紀錄選擇">
      <li v-for="event in events" :key="event.id"><button type="button" :aria-label="`選取3D紀錄：${event.title}`" @click="emit('select', event)">{{ event.title }}</button></li>
    </ul>
  </section>
</template>

<style scoped>
.terrain-view { position: absolute; inset: 0; z-index: 250; background: var(--surface, #fff); }
.terrain-canvas { width: 100%; height: 100%; }
.terrain-status { position: absolute; top: 4.5rem; right: 1rem; max-width: min(22rem, calc(100% - 2rem)); padding: .75rem; background: var(--surface, #fff); color: var(--ink, #202124); border: 1px solid var(--line, #e5e7eb); border-radius: .5rem; box-shadow: 0 2px 8px #0002; font-size: .875rem; line-height: 1.5; }
.terrain-status p { margin: 0 0 .5rem; }
.terrain-status summary { cursor: pointer; min-height: 2.75rem; display: flex; align-items: center; font-weight: 600; }
.terrain-status button { min-height: 2.75rem; padding: .5rem .75rem; border: 1px solid var(--line, #e5e7eb); border-radius: .5rem; background: var(--surface, #fff); color: var(--accent, #1967d2); cursor: pointer; }
.terrain-status button:focus-visible, .terrain-keyboard-records button:focus-visible { outline: 2px solid var(--accent, #1967d2); outline-offset: 2px; }
.terrain-keyboard-records { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.terrain-keyboard-records:focus-within { width: auto; height: auto; clip-path: none; left: 1rem; bottom: 1rem; list-style: none; padding: .5rem; background: white; }
.terrain-keyboard-records button, :deep(.terrain-record-link) { min-height: 2.75rem; display: block; border: 0; background: white; color: var(--ink, #202124); padding: .5rem; cursor: pointer; }
:deep(.maplibregl-ctrl-group button) { width: 2.75rem; height: 2.75rem; }
:deep(.maplibregl-popup-content) { padding: .25rem; border-radius: .5rem; }
</style>

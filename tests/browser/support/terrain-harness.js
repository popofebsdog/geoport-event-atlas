import { createApp, h, ref, nextTick } from "vue";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import TerrainView from "../../../src/components/TerrainView.vue";

document.body.style.margin = "0";
document.body.innerHTML = '<div id="stage" style="position:relative;height:100vh"><div id="leaflet-map" style="height:100%;visibility:hidden"></div><div id="app"></div></div>';
const map = L.map("leaflet-map", { zoomControl: false, zoomSnap: 0, zoomDelta: 0.25 }).setView([24.67, 121.4], 13);
const events = ref([{ id: "survey", title: "現調測點", category: "survey", lat: 24.67, lng: 121.4 }, { id: "simulation", title: "模擬結果", record_kind: "simulation", lat: 24.675, lng: 121.405 }]);
const features = ref([{ id: "range", name: "含內環範圍", description: "", geometry: { type: "Polygon", coordinates: [[[121.39,24.66],[121.42,24.66],[121.42,24.69],[121.39,24.66]],[[121.40,24.67],[121.41,24.67],[121.405,24.675],[121.40,24.67]]] }, style: { color: "#ff0000", lineStyle: "dash", opacity: 0.5, fillOpacity: 0.2 } }]);
const mounted = ref(true), selected = ref("survey"), baseMap = ref("satellite");
window.terrainFixture = { map, events, features, selected, baseMap, unmount: async () => { mounted.value = false; await nextTick(); } };
createApp({ render: () => mounted.value ? h(TerrainView, { map, project: { id: "project", lat: 24.67, lng: 121.4 }, events: events.value, features: features.value, focusedEventId: selected.value, baseMap: baseMap.value, onSelect: event => { selected.value = event.id; window.selectedRecord = event.id; }, onExit: () => { mounted.value = false; }, onReady: instance => { window.terrainInstance = instance; instance.on("remove", () => window.terrainRemoved = true); } }) : h("p", { id: "returned-2d" }, "已返回 2D 地圖") }).mount("#app");

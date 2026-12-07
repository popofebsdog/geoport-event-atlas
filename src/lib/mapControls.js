import L from "leaflet";

export function createBaseLayers(map) {
  const basic = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    updateWhenZooming: true,
    updateWhenIdle: true,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  });
  const satellite = L.tileLayer(
    "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    {
      maxZoom: 19,
      updateWhenZooming: true,
      updateWhenIdle: true,
      attribution:
        'Source: <a href="https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer">Esri</a>, Vantor, Earthstar Geographics, GIS User Community',
    },
  );
  satellite.addTo(map);
  return { basic, satellite };
}
export function changeBaseLayer(map, layers, kind) {
  if (!map || !layers?.[kind]) return;
  for (const layer of Object.values(layers))
    if (map.hasLayer(layer)) map.removeLayer(layer);
  layers[kind].addTo(map);
}
export function addZoomControls(map, onFit, label = "專案範圍", onZoom) {
  const control = L.control.zoom({ position: "bottomleft" }).addTo(map),
    button = document.createElement("button");
  button.type = "button";
  button.className = "map-extent-control";
  button.title = label;
  button.setAttribute("aria-label", label);
  button.innerHTML =
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M8 3H3v5M16 3h5v5M21 16v5h-5M8 21H3v-5"/><circle cx="12" cy="12" r="4"/></svg>';
  L.DomEvent.disableClickPropagation(button);
  L.DomEvent.on(button, "click", (event) => {
    L.DomEvent.stop(event);
    onFit();
  });
  control.getContainer().append(button);
  L.control
    .scale({
      position: "bottomleft",
      imperial: false,
      maxWidth: 110,
      updateWhenIdle: false,
    })
    .addTo(map);
  const North = L.Control.extend({
    options: { position: "topleft" },
    onAdd() {
      const north = L.DomUtil.create("div", "map-north-control");
      north.setAttribute("role", "img");
      north.setAttribute("aria-label", "指北針");
      north.title = "北方（2D 地圖維持北向上）";
      north.innerHTML =
        '<span aria-hidden="true">N</span><svg viewBox="0 0 24 32" width="20" height="28" aria-hidden="true"><path d="M12 1 23 30 12 23 1 30Z" fill="white" stroke="currentColor" stroke-width="1.5"/><path d="M12 1V23L1 30Z" fill="currentColor"/></svg>';
      L.DomEvent.disableClickPropagation(north);
      return north;
    },
  });
  new North().addTo(map);
  const container = control.getContainer();
  function zoomClick(event) {
    const button = event.target.closest(
      ".leaflet-control-zoom-in, .leaflet-control-zoom-out",
    );
    if (!button || !container.contains(button)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    // A single boundary flag is stale during flight; the zoom controller owns
    // target limits. Keep the public control.disable() state (both disabled).
    const disabled = [
      ...container.querySelectorAll(
        ".leaflet-control-zoom-in, .leaflet-control-zoom-out",
      ),
    ].every((item) => item.getAttribute("aria-disabled") === "true");
    if (!disabled)
      onZoom(
        button.classList.contains("leaflet-control-zoom-in") ? 1 : -1,
        event.shiftKey,
      );
    if (event.screenX > 0 && event.screenY > 0)
      map.getContainer().focus({ preventScroll: true });
  }
  function cleanup() {
    container.removeEventListener("click", zoomClick, true);
    map.off("unload", cleanup);
  }
  if (onZoom) {
    container.addEventListener("click", zoomClick, true);
    map.once("unload", cleanup);
  }
  return cleanup;
}

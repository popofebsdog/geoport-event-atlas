import { ref, shallowRef, watch } from "vue";
import L from "leaflet";
import { formatEventTime, recordVisual } from "../lib/timeline";
import { addZoomControls } from "../lib/mapControls";
import { useMapLayers } from "./useMapLayers";
import "../styles/map-context.css";

export function useProjectMap({
  selected,
  selectedId,
  visibleEvents,
  annotationDrawing,
  focusedEventId,
  showAllNames = ref(false),
  onEvent,
  onPick,
  onFit,
}) {
  const mapRef = shallowRef(null),
    layers = useMapLayers();
  const {
    baseMap,
    externalLayers,
    setBaseMap,
    toggleExternalLayer,
    setExternalOpacity,
    retryExternalLayer,
  } = layers;
  let map, markers, observer, animatingMap, pendingCamera;
  function zoomTransition(event) {
    animatingMap = event.target;
  }
  function zoomFinished(event) {
    if (animatingMap === event.target) animatingMap = null;
    const pending = pendingCamera;
    if (pending?.instance === event.target) {
      pendingCamera = null;
      if (map === event.target && map.getContainer().isConnected)
        pending.action(event.target);
    }
  }
  function runCamera(action) {
    if (!map) return;
    if (animatingMap === map) {
      // Keep one latest camera intent, not an input or animation backlog.
      pendingCamera = { instance: map, action };
    } else {
      pendingCamera = null;
      if (map.getContainer().isConnected) action(map);
    }
  }
  function paint() {
    if (!markers) return;
    // Release interactive labels before rebuilding their markers.
    markers.eachLayer((marker) => marker.unbindTooltip());
    markers.clearLayers();
    const groups = new Map();
    const order = new Map(
      visibleEvents.value.map((event, index) => [event.id, index + 1]),
    );
    for (const event of visibleEvents.value) {
      const lat = event.lat ?? selected.value?.lat,
        lng = event.lng ?? selected.value?.lng;
      if (typeof lat !== "number" || typeof lng !== "number") continue;
      const key = `${lat},${lng}`;
      if (!groups.has(key)) groups.set(key, { lat, lng, events: [] });
      groups.get(key).events.push(event);
    }
    for (const group of groups.values()) {
      const shared = group.events.length > 1,
        inherited = group.events.every((event) => event.lat == null),
        focused = group.events.some(
          (event) => event.id === focusedEventId.value,
        ),
        size = shared ? 32 : 28;
      function labelFor(events) {
        const label = document.createElement("div");
        label.className = "event-map-names";
        L.DomEvent.disableClickPropagation(label);
        L.DomEvent.disableScrollPropagation(label);
        for (const event of events) {
          const button = document.createElement("button");
          const visual = recordVisual(event);
          button.type = "button";
          button.className = "map-label-link";
          button.textContent = `${order.get(event.id)}. ${event.title}`;
          button.disabled = annotationDrawing.value;
          button.setAttribute("aria-label", `閱讀事件：${event.title}`);
          button.title =
            `${visual.label} · ${formatEventTime(event.occurred_at, event.date_precision)} · ` +
            (event.lat == null
              ? "沿用地區座標"
              : `${event.lat.toFixed(5)}, ${event.lng.toFixed(5)}`);
          if (event.id === focusedEventId.value) {
            button.classList.add("is-focused");
            button.setAttribute("aria-current", "step");
          }
          button.addEventListener("click", (click) => {
            click.stopPropagation();
            onEvent(event);
          });
          label.append(button);
        }
        if (shared || inherited) {
          const note = document.createElement("small");
          note.textContent =
            (inherited ? "沿用地區座標" : "共用位置") +
            (shared ? ` · ${group.events.length} 筆` : "");
          label.append(note);
        }
        return label;
      }
      const primary =
        group.events.find((event) => event.id === focusedEventId.value) ||
        group.events[0];
      const visual = recordVisual(primary);
      const pin = document.createElement("span");
      pin.className = `event-pin numbered${inherited ? " inherited" : ""}${shared ? " shared" : ""}${focused ? " focused" : ""}`;
      pin.dataset.recordKind = visual.kind;
      pin.dataset.shape = visual.shape;
      pin.style.setProperty("--record-color", visual.color);
      const number = document.createElement("span");
      number.textContent = shared
        ? Math.min(group.events.length, 9) +
          (group.events.length > 9 ? "+" : "")
        : order.get(primary.id);
      pin.append(number);
      const permanentEvents = showAllNames.value
        ? group.events
        : group.events.filter((event) => event.id === focusedEventId.value);
      const permanent = permanentEvents.length > 0;
      const marker = L.marker([group.lat, group.lng], {
        interactive: !annotationDrawing.value,
        bubblingMouseEvents: false,
        icon: L.divIcon({
          className: "",
          html: pin,
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
        }),
        title: shared
          ? `事件群組：${group.events.length} 筆`
          : `事件：${primary.title}`,
        zIndexOffset: focused ? 2000 : 1000,
      })
        .addTo(markers)
        .bindTooltip(labelFor(permanent ? permanentEvents : group.events), {
          permanent,
          interactive: !annotationDrawing.value,
          direction: "top",
          offset: [0, -12],
          className: "map-name-label event-name-label",
          opacity: 1,
        });
      marker.on("mouseover", () => {
        if (annotationDrawing.value) return;
        marker.setTooltipContent(labelFor(group.events));
        marker.openTooltip();
      });
      marker.on("mouseout", () => {
        if (permanent) marker.setTooltipContent(labelFor(permanentEvents));
        else marker.closeTooltip();
      });
      if (shared) {
        marker.bindPopup(labelFor(group.events), {
          className: "event-group-popup",
          maxWidth: 300,
        });
      } else marker.on("click", () => onEvent(primary));
    }
  }

  function setup() {
    if (map || !document.getElementById("map")) return;
    map = L.map("map", {
      zoomControl: false,
      zoomAnimation: true,
      fadeAnimation: false,
      zoomSnap: 0,
      zoomDelta: 0.25,
      wheelPxPerZoomLevel: 120,
    }).setView([23.85, 121], 7);
    // Prepare the quarter-step duration before Leaflet's first proxy transform.
    // Updating it in zoomanim is too late once another listener flushes style.
    const duration = Math.max(50, Math.min(250, map.options.zoomDelta * 250));
    map
      .getContainer()
      .style.setProperty("--atlas-zoom-duration", `${duration}ms`);
    // Keep actionable symbols above name labels, including nearby focused labels.
    map.getPane("markerPane").style.zIndex = "660";
    layers.attach(map);
    addZoomControls(map, onFit);
    markers = L.layerGroup().addTo(map);
    mapRef.value = map;
    map.on("zoomanim", zoomTransition);
    map.on("zoomend", zoomFinished);
    map.on("click", (event) => onPick(event.latlng));
    const instance = map;
    observer = new ResizeObserver((entries) => {
      if (
        map === instance &&
        instance.getContainer().isConnected &&
        entries[0].contentRect.width > 0 &&
        entries[0].contentRect.height > 0
      )
        instance.invalidateSize({ pan: false });
    });
    observer.observe(map.getContainer());
    paint();
  }
  function destroy() {
    pendingCamera = null;
    observer?.disconnect();
    observer = null;
    mapRef.value = null;
    const instance = map,
      finishingZoom = instance && animatingMap === instance;
    instance?.stop();
    layers.detach();
    markers?.eachLayer((marker) => {
      marker.unbindTooltip();
      marker.unbindPopup();
    });
    instance?.off("zoomanim", zoomTransition);
    instance?.off("zoomend", zoomFinished);
    // Leaflet 1.9 still has a 250 ms fallback after its CSS zoom starts.
    // Release workspace state now, but keep the old map's geometry alive until
    // its public zoomend so that callback never sees a deleted map pane.
    if (finishingZoom) instance.once("zoomend", () => instance.remove());
    else instance?.remove();
    animatingMap = null;
    map = null;
    markers = null;
  }
  watch(
    [
      selectedId,
      visibleEvents,
      annotationDrawing,
      focusedEventId,
      showAllNames,
    ],
    paint,
    {
      deep: true,
    },
  );
  return {
    mapRef,
    baseMap,
    externalLayers,
    setBaseMap,
    toggleExternalLayer,
    setExternalOpacity,
    retryExternalLayer,
    runCamera,
    setup,
    destroy,
  };
}

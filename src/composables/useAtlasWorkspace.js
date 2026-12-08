import {
  ref,
  computed,
  onMounted,
  onBeforeUnmount,
  onUnmounted,
  watch,
  nextTick,
} from "vue";
import L from "leaflet";
import proj4 from "proj4";
import { api, all, photoUrl } from "../services/api";
import { preparePhoto, prepareGif } from "../lib/media";
import {
  RECORD_KINDS,
  RECORD_VIEWS,
  recordKind as recordKindOf,
} from "../../shared/records";
import {
  filterEvents,
  chronologicalEvents,
  formatEventTime,
} from "../lib/timeline";
import { useProjectMap } from "./useProjectMap";
const INVESTIGATION_KINDS = ["survey", "simulation", "research"];
const INITIAL_READING_ZOOM = 16.5;

export function useAtlasWorkspace() {
  const projects = ref([]),
    events = ref([]),
    selectedId = ref(readProjectId());
  const features = ref([]),
    annotationDrawing = ref(false);
  const annotationsPanelOpen = ref(false);
  const overviewView = ref(null),
    mobileTab = ref("map"),
    showAnnotations = ref(false);
  const activeRecordKind = ref("event"),
    recordKind = ref("event"),
    time = ref("");
  const lastInvestigationKind = ref("survey");
  const historySession = ref(null);
  const workspaceMode = ref("guide");
  const showAllNames = ref(false),
    followAnnotations = ref(true),
    hiddenFeatureIds = ref([]),
    terrainMode = ref("2d");
  const focusedEventId = ref("");
  function readProjectId() {
    return (
      window.location.hash.match(/^#\/projects\/([a-zA-Z0-9-]{1,64})$/)?.[1] ||
      ""
    );
  }
  const busy = ref(false),
    loading = ref(true),
    error = ref(""),
    notice = ref(""),
    synced = ref("");
  const dialog = ref(null),
    formKind = ref(""),
    challengeKey = ref(0),
    token = ref("");
  const name = ref(""),
    eventProjectId = ref(""),
    mapMode = ref("browse"),
    lat = ref(""),
    lng = ref(""),
    crs = ref("wgs84"),
    east = ref(""),
    north = ref("");
  const title = ref(""),
    category = ref("other"),
    source = ref(""),
    description = ref(""),
    mediaDescription = ref(""),
    importMethod = ref("url"),
    date = ref(""),
    url = ref(""),
    activeEvent = ref(null);
  const readerWide = ref(false), pendingEvent = ref(null);
  let readGeneration = 0, cancelLocation = null;
  let readingCameraInitialized = false, readingCameraZoom = INITIAL_READING_ZOOM;
  let readingCameraRecordId = "";
  const photos = ref([]),
    photoBusy = ref(false);
  const retryPending = ref(false);
  let pendingSubmission = null;
  let formGeneration = 0;
  const photoSource = (photo) =>
    photo.startsWith("data:") ? photo : photoUrl(photo);
  async function selectPhotos(event, gif = false) {
    const generation = formGeneration;
    photoBusy.value = true;
    notice.value = "";
    try {
      const files = [...event.target.files];
      if (files.length + photos.value.length > 5)
        throw new Error("每個事件最多 5 張照片");
      const added = [];
      for (const file of files) {
        added.push(await (gif ? prepareGif(file) : preparePhoto(file)));
        if (generation !== formGeneration) return;
      }
      photos.value.push(...added);
    } catch (e) {
      if (generation === formGeneration) notice.value = e.message;
    } finally {
      if (generation === formGeneration) photoBusy.value = false;
      event.target.value = "";
    }
  }
  const selectGifs = (event) => selectPhotos(event, true);
  const editingId = ref(""),
    adminKey = ref(""),
    deleteTarget = ref(null),
    deleteDialog = ref(null),
    deleteError = ref("");
  const exportDialog = ref(null),
    exportError = ref("");
  const modeSwitchDisabled = computed(() => busy.value || photoBusy.value ||
    !!formKind.value || !!deleteTarget.value || annotationDrawing.value);
  const filterCategory = ref(""),
    filterFrom = ref(""),
    filterTo = ref("");
  const kindEvents = computed(() =>
    activeRecordKind.value === "all"
      ? events.value
      : events.value.filter(
          (event) => recordKindOf(event) === activeRecordKind.value,
        ),
  );
  const kindCounts = computed(() => ({
    all: events.value.length,
    ...Object.fromEntries(
      Object.keys(RECORD_KINDS).map((kind) => [
        kind,
        events.value.filter((event) => recordKindOf(event) === kind).length,
      ]),
    ),
  }));
  const visibleEvents = computed(() =>
    chronologicalEvents(
      filterEvents(kindEvents.value, {
        from: filterFrom.value,
        to: filterTo.value,
      }),
    ),
  );
  const datedHistory = (kind) => chronologicalEvents(filterEvents(
    events.value.filter((event) => recordKindOf(event) === kind),
    { from: filterFrom.value, to: filterTo.value },
  ));
  const eventHistory = computed(() => datedHistory("event"));
  const investigationHistory = computed(() => INVESTIGATION_KINDS.flatMap(datedHistory));
  const historyEvents = computed(() => historySession.value === "investigation"
    ? investigationHistory.value
    : historySession.value === "event" ? eventHistory.value : visibleEvents.value);
  const displayFeatures = computed(() =>
    features.value.filter(
      (feature) =>
        !hiddenFeatureIds.value.includes(feature.id) &&
        (!followAnnotations.value ||
          !focusedEventId.value ||
          !feature.event_id ||
          feature.event_id === focusedEventId.value),
    ),
  );
  function toggleFeature({ id, visible }) {
    if (!features.value.some((feature) => feature.id === id)) return;
    hiddenFeatureIds.value = visible
      ? hiddenFeatureIds.value.filter((value) => value !== id)
      : [...new Set([...hiddenFeatureIds.value, id])];
    if (visible) showAnnotations.value = true;
  }
  function cancelPendingRead() {
    readGeneration++;
    cancelLocation?.();
    pendingEvent.value = null;
    mapRef.value?.stop();
  }
  function preferredReadingZoom() {
    if (!readingCameraInitialized) return INITIAL_READING_ZOOM;
    return pendingEvent.value || cancelLocation ? readingCameraZoom : (mapRef.value?.getZoom() ?? INITIAL_READING_ZOOM);
  }
  function setRecordKind(kind) {
    if (
      !Object.hasOwn(RECORD_VIEWS, kind) || activeRecordKind.value === kind ||
      (historySession.value === "event" && kind !== "event") ||
      (historySession.value === "investigation" && !INVESTIGATION_KINDS.includes(kind))
    ) return;
    cancelPendingRead();
    activeRecordKind.value = kind;
    if (INVESTIGATION_KINDS.includes(kind)) lastInvestigationKind.value = kind;
    focusedEventId.value = "";
    activeEvent.value = null;
    filterCategory.value = "";
    if (historySession.value === "investigation") {
      const first = investigationHistory.value.find((event) => recordKindOf(event) === kind);
      if (first) view(first);
    } else {
      readingCameraInitialized = false;
      filterFrom.value = "";
      filterTo.value = "";
    }
  }
  function closeReader({ restoreFocus = true } = {}) {
    cancelPendingRead();
    readingCameraInitialized = false;
    historySession.value = null;
    activeEvent.value = null;
    readerWide.value = false;
    const closed = readGeneration;
    nextTick(() => {
      if (!restoreFocus || closed !== readGeneration || activeEvent.value || pendingEvent.value) return;
      document.querySelector(`.timeline [data-event-id="${focusedEventId.value}"] .event-card`)
        ?.focus({ preventScroll: true });
    });
  }
  function exitHistory() {
    closeReader();
  }
  function setWorkspaceMode(mode) {
    if (!["guide", "edit"].includes(mode) || workspaceMode.value === mode ||
      modeSwitchDisabled.value || dialog.value?.open || deleteDialog.value?.open || exportDialog.value?.open) return;
    closeReader({ restoreFocus: false });
    mapMode.value = "browse";
    annotationsPanelOpen.value = false;
    workspaceMode.value = mode;
  }
  const focusedEvent = computed(() =>
    visibleEvents.value.find((event) => event.id === focusedEventId.value),
  );
  const hasFilters = computed(() => !!(filterFrom.value || filterTo.value));
  const coordinatePreview = ref(null),
    previewMapEl = ref(null);
  let previewMap;
  let draftMarker,
    timer,
    fetching = false,
    generation = 0;
  let featureRevision = 0;
  const selected = computed(() =>
    projects.value.find((p) => p.id === selectedId.value),
  );
  const {
    mapRef,
    baseMap,
    externalLayers,
    setBaseMap,
    toggleExternalLayer,
    setExternalOpacity,
    retryExternalLayer,
    runCamera,
    setup: setupProjectMap,
    destroy: destroyProjectMap,
  } = useProjectMap({
    selected,
    selectedId,
    visibleEvents,
    annotationDrawing,
    focusedEventId,
    showAllNames,
    onEvent: view,
    onPick: pick,
    onFit: fitProject,
  });
  const dateFormat = formatEventTime;
  const canSubmit = computed(
    () =>
      !busy.value &&
      !photoBusy.value &&
      !!adminKey.value.trim() &&
      (editingId.value ||
        !import.meta.env.VITE_TURNSTILE_SITE_KEY ||
        token.value),
  );
  const markerIcon = (active) =>
    L.divIcon({
      className: "",
      html: `<span class="map-pin ${active ? "active" : ""}"></span>`,
      iconSize: [24, 24],
      iconAnchor: [12, 12],
    });

  async function locateEvent(event, { zoom = preferredReadingZoom() } = {}) {
    if (!selected.value || event.project_id !== selectedId.value ||
      !visibleEvents.value.some((item) => item.id === event.id)) return false;
    cancelLocation?.();
    readingCameraZoom = zoom;
    const instance = mapRef.value, projectId = selectedId.value,
      readVersion = readGeneration,
      differentRecord = readingCameraInitialized && readingCameraRecordId !== event.id;
    const point = L.latLng(event.lat ?? selected.value.lat, event.lng ?? selected.value.lng);
    focusedEventId.value = event.id;
    mobileTab.value = "map";
    annotationsPanelOpen.value = false;
    mapMode.value = "browse";
    await nextTick();
    if (mapRef.value !== instance || selectedId.value !== projectId ||
      focusedEventId.value !== event.id || !instance?.getContainer().isConnected) return false;
    const currentRead = () => mapRef.value === instance && selectedId.value === projectId &&
      readGeneration === readVersion && focusedEventId.value === event.id &&
      instance.getContainer().isConnected;
    const reachedTarget = (center, targetZoom) => currentRead() &&
      instance.latLngToContainerPoint(center).distanceTo(instance.getSize().divideBy(2)) <= 1 &&
      Math.abs(instance.getZoom() - targetZoom) < 0.001;
    const reached = () => reachedTarget(point, zoom);
    const completed = new Promise((resolve) => {
      const deadline = performance.now() + 4000;
      let timer, finished = false, contextTarget = null, contextMotion = false,
        startingFlight = false;
      const finish = (success) => {
        if (finished) return;
        finished = true;
        if (success) {
          readingCameraInitialized = true;
          readingCameraRecordId = event.id;
        }
        clearTimeout(timer);
        instance.off("moveend", moved);
        instance.off("dragstart", cancelled);
        instance.off("movestart", interrupted);
        if (cancelLocation === cancelled) cancelLocation = null;
        resolve(success);
      };
      const cancelled = () => finish(false);
      const interrupted = () => { if (contextMotion && !startingFlight) finish(false); };
      const valid = () => !finished && cancelLocation === cancelled && currentRead();
      const expired = () => {
        const stopContext = contextMotion && valid();
        finish(false);
        if (stopContext) instance.stop();
      };
      const fly = (center, targetZoom, duration, animate) => {
        if (!valid()) { finish(false); return; }
        startingFlight = true;
        try {
          instance.flyTo(center, targetZoom, { duration, animate });
        } finally {
          startingFlight = false;
        }
      };
      const moved = () => {
        if (!valid()) { finish(false); return; }
        if (contextMotion && performance.now() >= deadline) { expired(); return; }
        if (contextTarget) {
          if (!reachedTarget(contextTarget.center, contextTarget.zoom)) return;
          contextTarget = null;
          fly(point, zoom, 0.85, true);
        }
        if (!contextTarget && reached()) finish(true);
      };
      cancelLocation = cancelled;
      timer = setTimeout(expired, 4000);
      runCamera((current) => {
        if (cancelLocation !== cancelled || current !== instance ||
          selectedId.value !== projectId || focusedEventId.value !== event.id) {
          finish(false);
          return;
        }
        if (current.getContainer().clientWidth) current.invalidateSize();
        current.stop();
        const animate = terrainMode.value !== "3d" && !!current.getContainer().clientWidth &&
          !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const contextZoom = Math.max(current.getMinZoom(), zoom - 0.75);
        const near = current.latLngToContainerPoint(point)
          .distanceTo(current.getSize().divideBy(2)) <= current.getSize().x;
        if (animate && differentRecord && near && contextZoom < zoom - 0.001) {
          contextTarget = { center: current.getCenter(), zoom: contextZoom };
          contextMotion = true;
        }
        if (!contextTarget && reached()) { finish(true); return; }
        instance.on("moveend", moved);
        instance.on("dragstart", cancelled);
        instance.on("movestart", interrupted);
        const distance = current.getCenter().distanceTo(point);
        // The terrain scene mirrors this hidden map; resize must not interrupt a hidden flight.
        if (contextTarget) fly(contextTarget.center, contextTarget.zoom, 0.3, true);
        else fly(point, zoom, Math.min(1.4, 0.85 + distance / 100000), animate);
        if (!contextTarget && reached()) finish(true);
      });
    });
    scrollFocusedCard();
    return completed;
  }
  function scrollFocusedCard() {
    const card = document.querySelector(
      `.timeline [data-event-id="${focusedEventId.value}"]`,
    );
    if (card?.getClientRects().length) {
      card.scrollIntoView({
        block: "nearest",
        inline: "center",
        behavior:
          window.matchMedia("(prefers-reduced-motion: reduce)").matches
            ? "auto"
            : "smooth",
      });
    }
  }
  function readTourEvent(id) {
    const event = historyEvents.value.find((item) => item.id === id);
    if (event) {
      const wide = readerWide.value;
      view(event);
      readerWide.value = wide;
    }
  }
  function startEventHistory() {
    if (workspaceMode.value !== "guide") return;
    if (historySession.value === "investigation") return;
    const event = eventHistory.value.find((item) => item.id === focusedEventId.value) || eventHistory.value[0];
    if (event) view(event);
  }
  function startInvestigation() {
    if (workspaceMode.value !== "guide") return;
    if (historySession.value === "event") return;
    if (!historySession.value) readingCameraInitialized = false;
    const kind = INVESTIGATION_KINDS.includes(activeRecordKind.value)
      ? activeRecordKind.value
      : [lastInvestigationKind.value, ...INVESTIGATION_KINDS].find(
          (value) => investigationHistory.value.some((event) => recordKindOf(event) === value),
        ) || "survey";
    cancelPendingRead();
    activeRecordKind.value = kind;
    lastInvestigationKind.value = kind;
    historySession.value = "investigation";
    const candidates = investigationHistory.value.filter((event) => recordKindOf(event) === kind);
    const event = candidates.find((item) => item.id === focusedEventId.value) || candidates[0];
    if (event) view(event);
  }
  async function locateFeature(feature) {
    cancelPendingRead();
    const instance = mapRef.value,
      projectId = selectedId.value;
    mobileTab.value = "map";
    showAnnotations.value = true;
    await nextTick();
    if (
      mapRef.value !== instance ||
      selectedId.value !== projectId ||
      !instance?.getContainer().isConnected
    )
      return;
    instance.invalidateSize();
    instance.stop();
    instance.fitBounds(
      L.geoJSON({
        type: "Feature",
        geometry: feature.geometry,
        properties: {},
      }).getBounds(),
      { padding: [40, 40], maxZoom: 16, animate: false },
    );
  }
  function inspectFeature() {
    if (workspaceMode.value !== "edit") return;
    cancelPendingRead();
    activeEvent.value = null;
    mapMode.value = "browse";
    mobileTab.value = "map";
    annotationsPanelOpen.value = true;
    showAnnotations.value = true;
  }
  async function loadEvents(id) {
    const version = ++generation,
      revision = featureRevision;
    const [data, annotations] = await Promise.all([
      all(`/projects/${id}/events`),
      all(`/projects/${id}/features`),
    ]);
    if (version === generation && id === selectedId.value) {
      events.value = data;
      if (revision === featureRevision) features.value = annotations;
    }
  }
  function annotationsSaved(items) {
    if (!items.length || items[0].project_id !== selectedId.value) return;
    featureRevision++;
    const incoming = new Map(items.map((item) => [item.id, item]));
    features.value = [
      ...features.value.filter((feature) => !incoming.has(feature.id)),
      ...incoming.values(),
    ];
    annotationsPanelOpen.value = true;
  }
  function annotationsRemoved({ id, projectId }) {
    if (projectId !== selectedId.value) return;
    featureRevision++;
    features.value = features.value.filter((feature) => feature.id !== id);
  }
  async function refresh() {
    if (fetching) return;
    fetching = true;
    try {
      projects.value = await all("/projects");
      if (selectedId.value && !selected.value) {
        events.value = [];
        features.value = [];
        activeEvent.value = null;
        generation++;
        await nextTick();
        destroyProjectMap();
      }
      if (selected.value) await loadEvents(selectedId.value);
      synced.value = new Date().toLocaleTimeString("zh-TW", {
        hour: "2-digit",
        minute: "2-digit",
      });
      error.value = "";
    } catch (e) {
      error.value = `無法同步：${e.message}。請確認後端已啟動。`;
    } finally {
      loading.value = false;
      fetching = false;
    }
  }
  async function choose(p, navigate = true) {
    resetTransient();
    selectedId.value = p.id;
    if (navigate) window.location.hash = `/projects/${p.id}`;
    events.value = [];
    features.value = [];
    activeEvent.value = null;
    focusedEventId.value = "";
    filterCategory.value = "";
    filterFrom.value = "";
    filterTo.value = "";
    activeRecordKind.value = "event";
    lastInvestigationKind.value = "survey";
    hiddenFeatureIds.value = [];
    terrainMode.value = "2d";
    showAllNames.value = false;
    mobileTab.value = "map";
    showAnnotations.value = false;
    mapMode.value = "browse";
    await nextTick();
    setupProjectMap();
    try {
      await loadEvents(p.id);
      await nextTick();
      if (selectedId.value === p.id) {
        mapRef.value?.invalidateSize();
        fitProject();
      }
    } catch (e) {
      error.value = e.message;
    }
  }
  function resetTransient() {
    cancelPendingRead();
    readingCameraInitialized = false;
    historySession.value = null;
    workspaceMode.value = "guide";
    terrainMode.value = "2d";
    dialog.value?.close();
    deleteDialog.value?.close();
    exportDialog.value?.close();
    cleanForm();
    deleteTarget.value = null;
    notice.value = "";
    focusedEventId.value = "";
    annotationsPanelOpen.value = false;
    annotationDrawing.value = false;
  }
  async function goOverview(navigate = true) {
    resetTransient();
    selectedId.value = "";
    events.value = [];
    features.value = [];
    activeEvent.value = null;
    generation++;
    if (navigate) window.location.hash = "/";
    await nextTick();
    destroyProjectMap();
  }
  function syncRoute() {
    const id = readProjectId();
    if (id === selectedId.value) return;
    if (!id) {
      goOverview(false);
      return;
    }
    const project = projects.value.find((p) => p.id === id);
    if (project) choose(project, false);
    else {
      resetTransient();
      selectedId.value = id;
      events.value = [];
      features.value = [];
      activeEvent.value = null;
      generation++;
      nextTick(destroyProjectMap);
    }
  }
  function createProject(point) {
    lat.value = point?.lat ?? "";
    lng.value = point?.lng ?? "";
    openForm("project");
  }
  function pickEvent() {
    if (workspaceMode.value !== "edit") return;
    cancelPendingRead();
    terrainMode.value = "2d";
    mapRef.value?.stop();
    mapMode.value = "event";
    mobileTab.value = "map";
    annotationsPanelOpen.value = false;
  }
  function annotationInteraction(active) {
    const wasActive = annotationDrawing.value;
    annotationDrawing.value = active;
    if (active) {
      cancelPendingRead();
      terrainMode.value = "2d";
      mapRef.value?.stop();
      mapMode.value = "browse";
      mobileTab.value = "map";
      annotationsPanelOpen.value = false;
      showAnnotations.value = true;
    } else if (wasActive && selectedId.value) annotationsPanelOpen.value = true;
  }
  function fitProject() {
    cancelPendingRead();
    if (!mapRef.value || !selected.value) return;
    const instance = mapRef.value,
      projectId = selectedId.value;
    const bounds = L.latLngBounds([[selected.value.lat, selected.value.lng]]);
    for (const event of events.value)
      if (typeof event.lat === "number" && typeof event.lng === "number")
        bounds.extend([event.lat, event.lng]);
    if (features.value.length)
      bounds.extend(
        L.geoJSON(
          features.value.map((f) => ({
            type: "Feature",
            geometry: f.geometry,
            properties: {},
          })),
        ).getBounds(),
      );
    runCamera((current) => {
      if (current !== instance || selectedId.value !== projectId) return;
      current.fitBounds(bounds, {
        padding: [40, 40],
        maxZoom: 15,
        animate: false,
      });
    });
  }
  function openForm(kind) {
    if (busy.value || (selectedId.value && workspaceMode.value !== "edit")) return;
    formGeneration++;
    pendingSubmission = null;
    retryPending.value = false;
    photoBusy.value = false;
    editingId.value = "";
    formKind.value = kind;
    crs.value = "wgs84";
    token.value = "";
    challengeKey.value++;
    notice.value = "";
    mediaDescription.value = "";
    importMethod.value = "url";
    if (formKind.value === "project") {
      name.value = "";
    } else {
      eventProjectId.value = selectedId.value;
      const place = projects.value.find((p) => p.id === eventProjectId.value);
      lat.value = place?.lat ?? "";
      lng.value = place?.lng ?? "";
      title.value = "";
      category.value = "other";
      source.value = "";
      description.value = "";
      url.value = "";
      date.value = "";
      time.value = "";
      recordKind.value =
        activeRecordKind.value === "all" ? "event" : activeRecordKind.value;
      if (recordKind.value === "survey") category.value = "survey";
      photos.value = [];
    }
    dialog.value.showModal();
    nextTick(() => dialog.value.querySelector("input")?.focus());
  }
  function editRecord(kind, record) {
    if (busy.value || workspaceMode.value !== "edit") return;
    openForm(kind);
    editingId.value = record.id;
    if (kind === "project") {
      name.value = record.name;
      lat.value = record.lat;
      lng.value = record.lng;
    } else {
      eventProjectId.value = record.project_id;
      lat.value = record.lat ?? selected.value.lat;
      lng.value = record.lng ?? selected.value.lng;
      title.value = record.title;
      description.value = record.description;
      mediaDescription.value = record.media_description || "";
      url.value = record.url;
      category.value = record.category || "other";
      source.value = record.source || "";
      photos.value = [...(record.photos || [])];
      importMethod.value = photos.value.length
        ? "photos"
        : record.url
          ? "url"
          : mediaDescription.value
            ? "photos"
            : "url";
      recordKind.value = recordKindOf(record);
      if (!record.occurred_at || record.date_precision === "none") {
        date.value = "";
        time.value = "";
      } else if (
        record.date_precision === "date" ||
        /^\d{4}-\d{2}-\d{2}$/.test(record.occurred_at)
      ) {
        date.value = record.occurred_at.slice(0, 10);
        time.value = "";
      } else {
        const local = new Date(
          Date.parse(record.occurred_at) + 8 * 3600000,
        ).toISOString();
        date.value = local.slice(0, 10);
        time.value = local.slice(11, 16);
      }
    }
  }
  function askDelete(kind, record) {
    if (busy.value || workspaceMode.value !== "edit") return;
    deleteTarget.value = {
      kind,
      id: record.id,
      name: record.name || record.title,
    };
    deleteError.value = "";
    deleteDialog.value.showModal();
  }
  async function removeRecord() {
    busy.value = true;
    deleteError.value = "";
    const target = deleteTarget.value;
    try {
      await api(`/${target.kind}/${target.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${adminKey.value}` },
      });
      generation++;
      if (target.kind === "projects") {
        projects.value = projects.value.filter((p) => p.id !== target.id);
        if (selectedId.value === target.id) await goOverview();
      } else {
        events.value = events.value.filter((e) => e.id !== target.id);
        featureRevision++;
        features.value = features.value.map((feature) =>
          feature.event_id === target.id
            ? { ...feature, event_id: null }
            : feature,
        );
        if (activeEvent.value?.id === target.id) activeEvent.value = null;
      }
      deleteDialog.value.close();
    } catch (e) {
      deleteError.value = e.message;
    } finally {
      busy.value = false;
    }
  }
  function pick(position) {
    if (annotationDrawing.value || mapMode.value === "browse") return;
    openForm(mapMode.value);
    mapMode.value = "browse";
    lat.value = position.lat.toFixed(6);
    lng.value = position.lng.toFixed(6);
    if (draftMarker) draftMarker.remove();
    draftMarker = L.marker(position, { icon: markerIcon(true) }).addTo(
      mapRef.value,
    );
  }
  function closeForm() {
    if (!busy.value && !photoBusy.value) dialog.value.close();
  }
  function cleanForm() {
    formGeneration++;
    pendingSubmission = null;
    retryPending.value = false;
    photoBusy.value = false;
    photos.value = [];
    mediaDescription.value = "";
    importMethod.value = "url";
    clearCoordinatePreview();
    formKind.value = "";
    if (draftMarker) {
      draftMarker.remove();
      draftMarker = null;
    }
  }
  function coordinates() {
    let y = Number(lat.value),
      x = Number(lng.value);
    if (crs.value === "twd97") {
      if (!east.value || !north.value)
        throw new Error("請填寫 TWD97 X、Y 座標");
      [x, y] = proj4(
        "+proj=tmerc +lat_0=0 +lon_0=121 +k=0.9999 +x_0=250000 +y_0=0 +ellps=GRS80 +units=m +no_defs",
        "EPSG:4326",
        [Number(east.value), Number(north.value)],
      );
    } else if (lat.value === "" || lng.value === "")
      throw new Error("請填寫經緯度");
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      Math.abs(x) > 180 ||
      Math.abs(y) > 90
    )
      throw new Error("座標無效");
    return { lat: y, lng: x };
  }
  function clearCoordinatePreview() {
    previewMap?.remove();
    previewMap = null;
    coordinatePreview.value = null;
  }
  function validateRecordLocation() {
    notice.value = "";
    try {
      if (time.value && !date.value)
        throw new Error("填寫時間前請先選擇日期，或將時間留白。");
      const inherit = crs.value === "wgs84"
        ? lat.value === "" && lng.value === ""
        : east.value === "" && north.value === "";
      if (!inherit) coordinates();
      return true;
    } catch (error) {
      notice.value = error.message;
      return false;
    }
  }
  async function locateCoordinates() {
    notice.value = "";
    try {
      const point = coordinates();
      coordinatePreview.value = point;
      await nextTick();
      previewMap?.remove();
      previewMap = L.map(previewMapEl.value, {
        scrollWheelZoom: false,
        zoomAnimation: false,
      }).setView([point.lat, point.lng], 15);
      L.tileLayer(
        "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        {
          maxZoom: 19,
          attribution:
            'Source: <a href="https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer">Esri</a>, Vantor, Earthstar Geographics, and the GIS User Community',
        },
      ).addTo(previewMap);
      L.marker([point.lat, point.lng], { icon: markerIcon(true) }).addTo(
        previewMap,
      );
      mapRef.value?.setView([point.lat, point.lng], 15);
    } catch (e) {
      notice.value = e.message;
    }
  }
  watch([lat, lng, east, north, crs], () => {
    clearCoordinatePreview();
  });
  async function save() {
    if (busy.value || photoBusy.value) return;
    const fromRoute = selectedId.value,
      targetProjectId = eventProjectId.value,
      formVersion = formGeneration,
      wasUncertain = retryPending.value;
    let submittedRecord = false;
    busy.value = true;
    notice.value = "";
    try {
      if (formKind.value === "project") {
        const p = await api(
          editingId.value ? `/projects/${editingId.value}` : "/projects",
          {
            method: editingId.value ? "PUT" : "POST",
            headers: { Authorization: `Bearer ${adminKey.value}` },
            body: JSON.stringify({
              name: name.value,
              ...coordinates(),
              token: token.value,
            }),
          },
        );
        if (editingId.value)
          projects.value = projects.value.map((item) =>
            item.id === p.id ? p : item,
          );
        else projects.value.push(p);
        if (selectedId.value === fromRoute && !editingId.value) await choose(p);
      } else {
        if (!pendingSubmission) {
          // The logical payload is fixed before the first attempt. A lost reply
          // must replay this operation, even if another part of the app changes.
          if (time.value && !date.value)
            throw new Error("填寫時間前請先選擇日期，或將時間留白。");
          const date_precision = !date.value ? "none" : time.value ? "datetime" : "date";
          const occurred_at = date_precision === "none" ? null : date_precision === "date"
            ? date.value : new Date(`${date.value}T${time.value}:00+08:00`).toISOString();
          if (!targetProjectId) throw new Error("請先建立並選擇地區專案");
          pendingSubmission = {
            id: crypto.randomUUID(),
            method: editingId.value ? "PUT" : "POST",
            path: editingId.value ? `/events/${editingId.value}` : `/projects/${targetProjectId}/events`,
            projectId: targetProjectId,
            body: Object.freeze({
              title: title.value,
              ...((crs.value === "wgs84" && lat.value === "" && lng.value === "") ||
                  (crs.value === "twd97" && east.value === "" && north.value === "")
                ? { lat: null, lng: null } : coordinates()),
              category: category.value,
              source: source.value,
              description: description.value,
              ...(importMethod.value === "photos" || photos.value.length
                ? { media_description: mediaDescription.value } : {}),
              occurred_at,
              date_precision,
              record_kind: recordKind.value,
              url: url.value,
              photos: Object.freeze([...photos.value]),
            }),
          };
        }
        const operation = pendingSubmission;
        submittedRecord = true;
        const saved = await api(operation.path, {
          method: operation.method,
          headers: { Authorization: `Bearer ${adminKey.value}` },
          body: JSON.stringify({
            ...operation.body,
            submission_id: operation.id,
            // A receipt identifies the content, never its one-use verification.
            token: token.value,
          }),
        });
        if (!saved || typeof saved.id !== "string" || !saved.id ||
            saved.project_id !== operation.projectId)
          throw new Error("無法確認保存結果，請重試");
        if (selectedId.value === saved.project_id) {
          generation++;
          events.value = [
            ...events.value.filter((e) => e.id !== saved.id),
            saved,
          ];
          const wasReading = activeEvent.value?.id === saved.id;
          if (wasReading && recordKindOf(saved) !== activeRecordKind.value)
            closeReader();
          if (activeRecordKind.value !== "all")
            setRecordKind(recordKindOf(saved));
          if (wasReading) view(saved);
        }
      }
      pendingSubmission = null;
      retryPending.value = false;
      dialog.value.close();
      error.value = "";
    } catch (e) {
      if (submittedRecord && formVersion === formGeneration) {
        const definitelyRejected = [400, 401, 403, 404, 405, 413, 415, 422].includes(e.status);
        if (definitelyRejected && !wasUncertain) {
          pendingSubmission = null;
          retryPending.value = false;
        } else retryPending.value = true;
      }
      if (selectedId.value === fromRoute) notice.value = e.message;
      token.value = "";
      challengeKey.value++;
    } finally {
      busy.value = false;
    }
  }
  async function view(event) {
    if (!event || event.project_id !== selectedId.value ||
      !events.value.some((item) => item.id === event.id)) return;
    if (workspaceMode.value !== "guide") {
      focusedEventId.value = event.id;
      scrollFocusedCard();
      return;
    }
    const kind = recordKindOf(event), session = kind === "event" ? "event" : "investigation";
    if (historySession.value && historySession.value !== session) return;
    if (!historySession.value) readingCameraInitialized = false;
    const zoom = preferredReadingZoom();
    cancelPendingRead();
    activeRecordKind.value = kind;
    if (INVESTIGATION_KINDS.includes(kind)) lastInvestigationKind.value = kind;
    historySession.value = session;
    if (!historyEvents.value.some((item) => item.id === event.id)) return;
    pendingEvent.value = event;
    readerWide.value = false;
    const version = readGeneration, projectId = selectedId.value;
    const arrived = await locateEvent(event, { zoom });
    if (version !== readGeneration || selectedId.value !== projectId ||
      pendingEvent.value?.id !== event.id) return;
    pendingEvent.value = null;
    if (arrived) activeEvent.value = events.value.find((item) => item.id === event.id) || null;
  }
  function askExport() {
    if (workspaceMode.value !== "edit") return;
    exportError.value = "";
    exportDialog.value.showModal();
  }
  async function downloadData() {
    if (busy.value || !adminKey.value.trim() || !selected.value) return;
    busy.value = true;
    exportError.value = "";
    const projectId = selectedId.value;
    const snapshot = JSON.stringify(
      {
        version: 2,
        project: selected.value,
        events: events.value,
        features: features.value,
      },
      null,
      2,
    );
    try {
      await api("/admin/verify", {
        method: "POST",
        headers: { Authorization: `Bearer ${adminKey.value}` },
      });
      const blob = new Blob([snapshot], { type: "application/json" });
      const href = URL.createObjectURL(blob),
        a = document.createElement("a");
      a.href = href;
      a.download = `event-atlas-${projectId}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
      exportDialog.value.close();
    } catch (e) {
      exportError.value = e.message;
    } finally {
      busy.value = false;
    }
  }
  watch(visibleEvents, (items) => {
    if (
      focusedEventId.value &&
      !items.some((event) => event.id === focusedEventId.value)
    ) {
      focusedEventId.value = "";
    }
  });
  watch(mobileTab, async () => {
    await nextTick();
    if (mapRef.value?.getContainer().clientWidth) mapRef.value.invalidateSize();
    if (mobileTab.value === "sidebar") scrollFocusedCard();
  });
  onMounted(async () => {
    window.addEventListener("hashchange", syncRoute);
    await refresh();
    if (selected.value) {
      await nextTick();
      setupProjectMap();
      fitProject();
    }
    timer = setInterval(() => {
      if (
        !document.hidden &&
        !busy.value &&
        !formKind.value &&
        !deleteTarget.value &&
        !annotationDrawing.value
      )
        refresh();
    }, 15000);
  });
  onBeforeUnmount(() => {
    cancelPendingRead();
    previewMap?.remove();
    clearInterval(timer);
    window.removeEventListener("hashchange", syncRoute);
    generation++;
  });
  onUnmounted(destroyProjectMap);

  return {
    projects,
    events,
    activeRecordKind,
    workspaceMode,
    setWorkspaceMode,
    modeSwitchDisabled,
    historyEvents,
    eventHistory,
    investigationHistory,
    pendingEvent,
    historySession,
    exitHistory,
    startEventHistory,
    recordKind,
    time,
    kindEvents,
    kindCounts,
    setRecordKind,
    showAllNames,
    followAnnotations,
    hiddenFeatureIds,
    displayFeatures,
    toggleFeature,
    terrainMode,
    closeReader,
    selectGifs,
    selectedId,
    features,
    mapRef,
    annotationDrawing,
    overviewView,
    mobileTab,
    showAnnotations,
    annotationsPanelOpen,
    baseMap,
    externalLayers,
    setBaseMap,
    toggleExternalLayer,
    setExternalOpacity,
    retryExternalLayer,
    focusedEventId,
    busy,
    loading,
    error,
    notice,
    synced,
    dialog,
    formKind,
    challengeKey,
    token,
    name,
    eventProjectId,
    mapMode,
    lat,
    lng,
    crs,
    east,
    north,
    title,
    category,
    source,
    description,
    mediaDescription,
    importMethod,
    date,
    url,
    activeEvent,
    readerWide,
    photos,
    photoBusy,
    retryPending,
    photoSource,
    selectPhotos,
    editingId,
    adminKey,
    deleteTarget,
    deleteDialog,
    deleteError,
    exportDialog,
    exportError,
    filterCategory,
    filterFrom,
    filterTo,
    visibleEvents,
    focusedEvent,
    hasFilters,
    coordinatePreview,
    previewMapEl,
    selected,
    dateFormat,
    canSubmit,
    locateEvent,
    readTourEvent,
    startInvestigation,
    locateFeature,
    inspectFeature,
    choose,
    goOverview,
    createProject,
    pickEvent,
    annotationInteraction,
    annotationsSaved,
    annotationsRemoved,
    fitProject,
    openForm,
    editRecord,
    askDelete,
    removeRecord,
    closeForm,
    cleanForm,
    locateCoordinates,
    validateRecordLocation,
    clearCoordinatePreview,
    save,
    view,
    askExport,
    downloadData,
    refresh,
  };
}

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
import { useScrollGuide } from "./useScrollGuide";
const INVESTIGATION_KINDS = ["survey", "simulation", "research"];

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
    date = ref(""),
    url = ref(""),
    activeEvent = ref(null);
  const readerWide = ref(false);
  const photos = ref([]),
    photoBusy = ref(false);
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
  function setRecordKind(kind) {
    if (
      !Object.hasOwn(RECORD_VIEWS, kind) ||
      activeRecordKind.value === kind ||
      (historySession.value === "event" && kind !== "event") ||
      (historySession.value === "investigation" && !INVESTIGATION_KINDS.includes(kind))
    ) return;
    stopScrollGuide();
    mapRef.value?.stop();
    activeRecordKind.value = kind;
    if (INVESTIGATION_KINDS.includes(kind)) lastInvestigationKind.value = kind;
    focusedEventId.value = "";
    activeEvent.value = null;
    filterCategory.value = "";
    filterFrom.value = "";
    filterTo.value = "";
    if (historySession.value === "investigation") {
      const first = visibleEvents.value[0];
      if (first) view(first);
    }
  }
  function closeReader() {
    historySession.value = null;
    activeEvent.value = null;
    readerWide.value = false;
    nextTick(() =>
      document
        .querySelector(
          `.timeline [data-event-id="${focusedEventId.value}"] .event-card`,
        )
        ?.focus({ preventScroll: true }),
    );
  }
  function exitHistory() {
    closeReader();
    setRecordKind("all");
  }
  const focusedEvent = computed(() =>
    visibleEvents.value.find((event) => event.id === focusedEventId.value),
  );
  const {
    scrollGuideEnabled,
    toggleScrollGuide,
    stopScrollGuide,
    pauseScrollGuide,
  } = useScrollGuide({
    events: visibleEvents,
    focusedId: focusedEventId,
    projectId: selectedId,
    recordKind: activeRecordKind,
    paused: computed(
      () =>
        !!activeEvent.value ||
        busy.value ||
        !!formKind.value ||
        annotationDrawing.value,
    ),
    select: (event) => locateEvent(event, { fromScroll: true }),
  });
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

  async function locateEvent(event, { fromScroll = false } = {}) {
    if (
      !selected.value ||
      event.project_id !== selectedId.value ||
      !visibleEvents.value.some((item) => item.id === event.id)
    )
      return;
    const instance = mapRef.value,
      projectId = selectedId.value,
      point = [
        event.lat ?? selected.value.lat,
        event.lng ?? selected.value.lng,
      ];
    focusedEventId.value = event.id;
    if (!fromScroll) mobileTab.value = "map";
    annotationsPanelOpen.value = false;
    mapMode.value = "browse";
    await nextTick();
    if (
      mapRef.value !== instance ||
      selectedId.value !== projectId ||
      focusedEventId.value !== event.id ||
      !instance?.getContainer().isConnected
    )
      return;
    runCamera((current) => {
      if (
        current !== instance ||
        selectedId.value !== projectId ||
        focusedEventId.value !== event.id
      )
        return;
      if (current.getContainer().clientWidth) current.invalidateSize();
      current.stop();
      current.flyTo(point, 15, {
        duration: 0.7,
        animate:
          !fromScroll &&
          !!current.getContainer().clientWidth &&
          !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      });
    });
    if (!fromScroll) scrollFocusedCard();
  }
  function scrollFocusedCard() {
    const card = document.querySelector(
      `.timeline [data-event-id="${focusedEventId.value}"]`,
    );
    if (card?.getClientRects().length) {
      if (scrollGuideEnabled.value) pauseScrollGuide();
      card.scrollIntoView({
        block: scrollGuideEnabled.value ? "center" : "nearest",
        behavior:
          scrollGuideEnabled.value ||
          window.matchMedia("(prefers-reduced-motion: reduce)").matches
            ? "auto"
            : "smooth",
      });
    }
  }
  function readTourEvent(id) {
    const event = visibleEvents.value.find((item) => item.id === id);
    if (event) {
      const wide = readerWide.value;
      view(event);
      readerWide.value = wide;
    }
  }
  function startEventHistory() {
    if (historySession.value === "investigation") return;
    setRecordKind("event");
    const event = focusedEvent.value || visibleEvents.value[0];
    if (event) view(event);
  }
  function startInvestigation() {
    if (historySession.value === "event") return;
    const kind = INVESTIGATION_KINDS.includes(activeRecordKind.value)
      ? activeRecordKind.value
      : [lastInvestigationKind.value, ...INVESTIGATION_KINDS].find(
          (value) => kindCounts.value[value] > 0,
        ) || "survey";
    setRecordKind(kind);
    historySession.value = "investigation";
    const event = focusedEvent.value || visibleEvents.value[0];
    if (event) view(event);
  }
  async function locateFeature(feature) {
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
    historySession.value = null;
    stopScrollGuide();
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
    terrainMode.value = "2d";
    stopScrollGuide();
    mapRef.value?.stop();
    mapMode.value = "event";
    mobileTab.value = "map";
    annotationsPanelOpen.value = false;
  }
  function annotationInteraction(active) {
    const wasActive = annotationDrawing.value;
    annotationDrawing.value = active;
    if (active) {
      terrainMode.value = "2d";
      stopScrollGuide();
      mapRef.value?.stop();
      mapMode.value = "browse";
      mobileTab.value = "map";
      annotationsPanelOpen.value = false;
      showAnnotations.value = true;
    } else if (wasActive && selectedId.value) annotationsPanelOpen.value = true;
  }
  function fitProject() {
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
    if (busy.value) return;
    formGeneration++;
    photoBusy.value = false;
    editingId.value = "";
    formKind.value = kind;
    crs.value = "wgs84";
    token.value = "";
    challengeKey.value++;
    notice.value = "";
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
    if (busy.value) return;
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
      url.value = record.url;
      category.value = record.category || "other";
      source.value = record.source || "";
      photos.value = [...(record.photos || [])];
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
    photoBusy.value = false;
    photos.value = [];
    previewMap?.remove();
    previewMap = null;
    coordinatePreview.value = null;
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
    previewMap?.remove();
    previewMap = null;
    coordinatePreview.value = null;
  });
  async function save() {
    const fromRoute = selectedId.value,
      targetProjectId = eventProjectId.value;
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
        if (selectedId.value === fromRoute) await choose(p);
      } else {
        // datetime-local is explicitly Taiwan time, independent of the visitor's time zone.
        if (time.value && !date.value)
          throw new Error("填寫時間前請先選擇日期，或將時間留白。");
        const date_precision = !date.value
          ? "none"
          : time.value
            ? "datetime"
            : "date";
        const occurred_at =
          date_precision === "none"
            ? null
            : date_precision === "date"
              ? date.value
              : new Date(`${date.value}T${time.value}:00+08:00`).toISOString();
        if (!targetProjectId) throw new Error("請先建立並選擇地區專案");
        const saved = await api(
          editingId.value
            ? `/events/${editingId.value}`
            : `/projects/${targetProjectId}/events`,
          {
            method: editingId.value ? "PUT" : "POST",
            headers: { Authorization: `Bearer ${adminKey.value}` },
            body: JSON.stringify({
              title: title.value,
              ...((crs.value === "wgs84" &&
                lat.value === "" &&
                lng.value === "") ||
              (crs.value === "twd97" && east.value === "" && north.value === "")
                ? { lat: null, lng: null }
                : coordinates()),
              category: category.value,
              source: source.value,
              description: description.value,
              occurred_at,
              date_precision,
              record_kind: recordKind.value,
              url: url.value,
              photos: photos.value,
              token: token.value,
            }),
          },
        );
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
      dialog.value.close();
      error.value = "";
    } catch (e) {
      if (selectedId.value === fromRoute) notice.value = e.message;
      token.value = "";
      challengeKey.value++;
    } finally {
      busy.value = false;
    }
  }
  function view(event) {
    if (!event || event.project_id !== selectedId.value) return;
    const kind = recordKindOf(event);
    const session = kind === "event" ? "event" : "investigation";
    if (historySession.value && historySession.value !== session) return;
    setRecordKind(kind);
    historySession.value = session;
    locateEvent(event);
    readerWide.value = false;
    activeEvent.value = event;
  }
  function askExport() {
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
    scrollGuideEnabled,
    toggleScrollGuide,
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
    date,
    url,
    activeEvent,
    readerWide,
    photos,
    photoBusy,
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
    save,
    view,
    askExport,
    downloadData,
    refresh,
  };
}

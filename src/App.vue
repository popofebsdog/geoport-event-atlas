<script setup>
import {
  provide,
  defineAsyncComponent,
  watch,
  nextTick,
  computed,
  ref,
} from "vue";
import "./styles/terrain-integration.css";
import "./styles/workspace-modes.css";
import { RECORD_KINDS, RECORD_VIEWS } from "../shared/records";
import { useAtlasWorkspace } from "./composables/useAtlasWorkspace";
import { workspaceKey } from "./composables/workspaceContext";
import AtlasIcon from "./components/AtlasIcon.vue";
import MapLayers from "./components/MapLayers.vue";
import RecordKindIcon from "./components/RecordKindIcon.vue";
import AppHeader from "./components/AppHeader.vue";
import RegionOverview from "./components/RegionOverview.vue";
import MapAnnotations from "./components/MapAnnotations.vue";
import EventTour from "./components/EventTour.vue";
import EventTimeline from "./components/EventTimeline.vue";
import HistoryRail from "./components/HistoryRail.vue";
import EventReader from "./components/EventReader.vue";
import RecordEditor from "./components/RecordEditor.vue";
const TerrainView = defineAsyncComponent(
  () => import("./components/TerrainView.vue"),
);
const workspace = useAtlasWorkspace();
provide(workspaceKey, workspace);
const {
  selected,
  workspaceMode,
  setWorkspaceMode,
  modeSwitchDisabled,
  activeRecordKind,
  kindCounts,
  setRecordKind,
  historySession,
  historyEvents,
  eventHistory,
  investigationHistory,
  pendingEvent,
  readTourEvent,
  exitHistory,
  activeEvent,
  readerWide,
  showAllNames,
  followAnnotations,
  hiddenFeatureIds,
  displayFeatures,
  toggleFeature,
  terrainMode,
  selectedId,
  projects,
  events,
  features,
  loading,
  busy,
  error,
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
  mapRef,
  adminKey,
  annotationDrawing,
  focusedEventId,
  visibleEvents,
  mapMode,
  goOverview,
  createProject,
  choose,
  openForm,
  askExport,
  editRecord,
  askDelete,
  annotationInteraction,
  annotationsSaved,
  annotationsRemoved,
  inspectFeature,
  locateFeature,
  pickEvent,
  fitProject,
  startInvestigation,
  startEventHistory,
  view,
  exportDialog,
  exportError,
  downloadData,
  deleteDialog,
  deleteTarget,
  deleteError,
  removeRecord,
} = workspace;
const newRecordLabel = computed(() =>
  activeRecordKind.value === "all"
    ? "新增紀錄"
    : activeRecordKind.value === "event"
      ? "新增事件"
      : "新增" + RECORD_KINDS[activeRecordKind.value],
);
const recordViewKinds = computed(() =>
  historySession.value === "event"
    ? ["event"]
    : historySession.value === "investigation"
      ? ["survey", "simulation", "research"]
      : Object.keys(RECORD_VIEWS),
);
const historyNavigation = ref(null);
async function exitHistoryNavigation() {
  exitHistory();
  await nextTick();
  historyNavigation.value
    ?.querySelector('[role="tab"][aria-selected="true"]')
    ?.focus();
}
function moveRecordTab(event, index) {
  const next =
    (index + recordViewKinds.value.length) % recordViewKinds.value.length;
  setRecordKind(recordViewKinds.value[next]);
  event.currentTarget.parentElement.children[next].focus();
}
function changeTerrainMode(mode) {
  if (annotationDrawing.value) return;
  mapRef.value?.stop();
  mapMode.value = "browse";
  mobileTab.value = "map";
  annotationsPanelOpen.value = false;
  terrainMode.value = mode;
}
watch(terrainMode, async (mode) => {
  const instance = mapRef.value;
  if (mode !== "2d" || !instance) return;
  await nextTick();
  if (mapRef.value === instance && instance.getContainer().isConnected)
    instance.invalidateSize({ animate: false });
});
</script>

<template>
  <AppHeader />
  <div v-if="error" role="alert" class="banner">{{ error }}</div>
  <RegionOverview
    v-if="!selectedId"
    :projects="projects"
    :loading="loading"
    :view="overviewView"
    @open="choose"
    @create="createProject"
    @view="overviewView = $event"
  />
  <template v-else-if="selected">
    <nav class="project-nav flex items-center gap-4" aria-label="專案導覽">
      <button
        class="back-to-projects"
        aria-label="所有地區專案"
        @click="goOverview()"
      >
        <AtlasIcon name="back" /><span>所有專案</span>
      </button>
      <div class="project-title min-w-0 flex-1">
        <h1>{{ selected.name }}</h1>
      </div>
      <div class="workspace-mode-control" role="group" aria-label="專案模式">
        <button
          type="button"
          :aria-pressed="workspaceMode === 'guide'"
          :disabled="modeSwitchDisabled"
          @click="setWorkspaceMode('guide')"
        >
          導覽模式
        </button>
        <button
          type="button"
          :aria-pressed="workspaceMode === 'edit'"
          :disabled="modeSwitchDisabled"
          @click="setWorkspaceMode('edit')"
        >
          新增模式
        </button>
      </div>
    </nav>
    <div
      ref="historyNavigation"
      class="history-navigation"
      :class="{ 'history-session-nav': !!historySession }"
    >
      <nav class="record-kind-tabs" role="tablist" aria-label="資料分類">
        <button
          v-for="(kind, index) in recordViewKinds"
          :key="kind"
          role="tab"
          :aria-label="RECORD_VIEWS[kind]"
          :aria-selected="activeRecordKind === kind"
          :tabindex="activeRecordKind === kind ? 0 : -1"
          @click="setRecordKind(kind)"
          @keydown.right.prevent="moveRecordTab($event, index + 1)"
          @keydown.left.prevent="moveRecordTab($event, index - 1)"
          @keydown.home.prevent="moveRecordTab($event, 0)"
          @keydown.end.prevent="
            moveRecordTab($event, recordViewKinds.length - 1)
          "
        >
          <RecordKindIcon v-if="kind !== 'all'" :kind="kind" />
          {{ RECORD_VIEWS[kind]
          }}<span aria-hidden="true">{{ kindCounts[kind] }}</span>
        </button>
      </nav>
      <button
        v-if="historySession"
        type="button"
        class="history-exit"
        @click="exitHistoryNavigation"
      >
        返回導覽
      </button>
    </div>
    <div
      v-if="!activeEvent && !pendingEvent"
      class="mobile-workspace-tabs"
      role="group"
      aria-label="專案檢視"
    >
      <button
        :aria-pressed="mobileTab === 'map'"
        @click="
          mobileTab = 'map';
          annotationsPanelOpen = false;
        "
      >
        地圖</button
      ><button
        :aria-pressed="mobileTab === 'sidebar'"
        @click="
          mobileTab = 'sidebar';
          annotationsPanelOpen = false;
        "
      >
        {{ activeRecordKind === "event" ? "時間軸" : "資料清單" }}
      </button>
      <button
        v-if="workspaceMode === 'edit'"
        class="primary"
        :disabled="busy"
        @click="openForm('event')"
      >
        ＋ {{ newRecordLabel }}
      </button>
    </div>
    <main
      class="workspace project-workspace"
      :class="{
        'mobile-show-sidebar': mobileTab === 'sidebar',
        'has-reader': !!(activeEvent || pendingEvent),
        'reader-expanded': !!activeEvent && readerWide,
      }"
      :aria-busy="busy"
    >
      <aside
        class="timeline-panel"
        :aria-label="
          '專案' +
          (activeRecordKind === 'all'
            ? '全部資料'
            : RECORD_KINDS[activeRecordKind])
        "
      >
        <div v-if="workspaceMode === 'edit'" class="timeline-head">
          <button
            class="primary wide new-event-primary"
            :disabled="busy"
            @click="openForm('event')"
          >
            ＋ {{ newRecordLabel }}
          </button>
          <div class="project-record-actions">
            <div
              class="project-management-options"
              role="group"
              aria-label="專案管理"
            >
              <button @click="askExport">匯出專案</button>
              <button @click="editRecord('project', selected)">編輯地區</button>
              <button
                class="danger-text"
                @click="askDelete('projects', selected)"
              >
                刪除地區
              </button>
            </div>
          </div>
        </div>
        <EventTour
          v-if="
            workspaceMode === 'guide' &&
            events.length &&
            !activeEvent &&
            !historySession &&
            !annotationDrawing &&
            !annotationsPanelOpen &&
            mapMode === 'browse'
          "
          :events="visibleEvents"
          :current-id="focusedEventId"
          :record-kind="activeRecordKind"
          :has-events="eventHistory.length > 0"
          :has-investigations="investigationHistory.length > 0"
          @read="startEventHistory"
          @investigate="startInvestigation"
        />
        <EventTimeline />
      </aside>
      <section class="map-panel project-map-panel" aria-label="專案地圖">
        <div
          class="project-map-canvas"
          :class="{ 'terrain-active': terrainMode === '3d' }"
        >
          <!-- Leaflet owns this element's classes; Vue state belongs on its parent. -->
          <div id="map"></div>
          <TerrainView
            v-if="terrainMode === '3d' && mapRef"
            :key="selectedId"
            :map="mapRef"
            :project="selected"
            :events="visibleEvents"
            :features="showAnnotations ? displayFeatures : []"
            :focused-event-id="focusedEventId"
            :base-map="baseMap"
            @select="view"
            @exit="changeTerrainMode('2d')"
          />
          <MapLayers
            :model-value="baseMap"
            :show-all-names="showAllNames"
            :follow-annotations="followAnnotations"
            :features="features"
            :hidden-feature-ids="hiddenFeatureIds"
            :terrain-mode="terrainMode"
            @update:show-all-names="showAllNames = $event"
            @update:follow-annotations="followAnnotations = $event"
            @toggle-feature="toggleFeature"
            @update:terrain-mode="changeTerrainMode"
            :external-layers="externalLayers"
            annotations
            :can-annotate="workspaceMode === 'edit'"
            :annotations-open="annotationsPanelOpen"
            :show-annotations="showAnnotations"
            :count="features.length"
            :event-count="visibleEvents.length"
            :disabled="annotationDrawing"
            @update:model-value="setBaseMap"
            @toggle-external="toggleExternalLayer"
            @opacity-external="setExternalOpacity"
            @retry-external="retryExternalLayer"
            @update:show-annotations="showAnnotations = $event"
            @open-panel="annotationsPanelOpen = false"
            @manage="
              terrainMode = '2d';
              mobileTab = 'map';
              mapMode = 'browse';
              showAnnotations = true;
              annotationsPanelOpen = true;
            "
          />
          <div v-if="mapMode === 'event'" class="map-pick-hint" role="status">
            <span>點擊地圖設定事件位置</span
            ><button @click="mapMode = 'browse'">取消選點</button>
          </div>
          <div id="map-drawing-controls"></div>
          <aside
            v-show="workspaceMode === 'edit' && annotationsPanelOpen"
            class="map-annotations-panel"
            aria-label="地圖標註管理"
          >
            <header
              class="annotation-panel-heading flex items-center justify-between gap-3"
            >
              <div>
                <span class="workspace-eyebrow">繪製與管理</span>
                <h2>建立標註</h2>
              </div>
              <button
                class="icon-button"
                aria-label="關閉標註管理"
                @click="annotationsPanelOpen = false"
              >
                <AtlasIcon name="close" />
              </button>
            </header>
            <MapAnnotations
              v-if="mapRef"
              :key="selectedId"
              :map="mapRef"
              :project-id="selectedId"
              :features="features"
              :events="events"
              :display-features="displayFeatures"
              :hidden-feature-ids="hiddenFeatureIds"
              @visibility-change="toggleFeature"
              :visible="showAnnotations"
              v-model:admin-key="adminKey"
              @drawing-change="annotationInteraction"
              @inspect="inspectFeature"
              @locate="
                (feature) => {
                  locateFeature(feature);
                  annotationsPanelOpen = false;
                }
              "
              @saved="annotationsSaved"
              @removed="annotationsRemoved"
            />
          </aside>
        </div>
        <HistoryRail
          v-if="
            !annotationDrawing && !annotationsPanelOpen && mapMode === 'browse'
          "
          :events="historySession ? historyEvents : visibleEvents"
          :current-id="focusedEventId"
          :session="workspaceMode === 'guide' ? historySession : null"
          @select="readTourEvent"
        />
      </section>
      <EventReader />
    </main>
  </template>
  <section v-else class="missing-project">
    <h1>{{ loading ? "載入地區專案…" : "找不到地區專案" }}</h1>
    <p>可返回總覽，選擇其他調查地區。</p>
    <button aria-label="所有地區專案" @click="goOverview()">所有專案</button>
  </section>
  <RecordEditor />
  <dialog
    ref="exportDialog"
    @cancel="busy && $event.preventDefault()"
    aria-labelledby="export-heading"
  >
    <form @submit.prevent="downloadData">
      <h2 id="export-heading">匯出紀錄</h2>
      <p class="hint">
        匯出此地點全部 {{ events.length }} 筆紀錄，不受目前篩選條件影響。
      </p>
      <label
        >管理員金鑰<input
          v-model="adminKey"
          type="password"
          required
          autocomplete="off"
          placeholder="輸入管理員金鑰"
      /></label>
      <p v-if="exportError" class="error" role="alert">{{ exportError }}</p>
      <div class="form-footer">
        <button type="button" :disabled="busy" @click="exportDialog.close()">
          取消</button
        ><button class="primary" :disabled="busy || !adminKey.trim()">
          {{ busy ? "驗證中…" : "驗證並匯出" }}
        </button>
      </div>
    </form>
  </dialog>
  <dialog
    ref="deleteDialog"
    @close="deleteTarget = null"
    @cancel="busy && $event.preventDefault()"
    aria-labelledby="delete-heading"
  >
    <form v-if="deleteTarget" @submit.prevent="removeRecord">
      <h2 id="delete-heading">
        {{ deleteTarget.kind === "projects" ? "刪除地區" : "刪除事件" }}
      </h2>
      <p class="hint">
        確定刪除「{{ deleteTarget.name }}」？{{
          deleteTarget.kind === "projects"
            ? "此地區的所有事件也會一起刪除。"
            : ""
        }}此操作無法復原。
      </p>
      <label
        >管理員金鑰<input
          v-model="adminKey"
          type="password"
          required
          autocomplete="off"
      /></label>
      <p v-if="deleteError" class="error" role="alert">{{ deleteError }}</p>
      <div class="form-footer">
        <button type="button" :disabled="busy" @click="deleteDialog.close()">
          取消</button
        ><button class="danger-button" :disabled="busy || !adminKey">
          {{ busy ? "刪除中…" : "確認刪除" }}
        </button>
      </div>
    </form>
  </dialog>
</template>

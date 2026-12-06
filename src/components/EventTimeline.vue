<script setup>
import { ref, nextTick } from "vue";
import { useWorkspace } from "../composables/workspaceContext";
import { recordVisual } from "../lib/timeline";
import { RECORD_KINDS } from "../../shared/records";
import { splitStoredMedia } from "../../shared/photo-media";
const {
  kindEvents,
  activeRecordKind,
  visibleEvents,
  hasFilters,
  filterCategory,
  showAllNames,
  filterFrom,
  filterTo,
  mapMode,
  focusedEventId,
  selected,
  dateFormat,
  pickEvent,
  editRecord,
  askDelete,
  openForm,
  scrollGuideEnabled,
  toggleScrollGuide,
} = useWorkspace();
const filtersPanel = ref(null),
  fromInput = ref(null);
function mediaSummary(record) {
  const { photos, animations, unknown } = splitStoredMedia(record);
  return [
    photos.length ? `${photos.length} 張照片` : "",
    animations.length ? `${animations.length} 個 GIF` : "",
    unknown.length ? `${unknown.length} 個未知媒體` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
async function clearFilters() {
  filterCategory.value = "";
  filterFrom.value = "";
  filterTo.value = "";
  filtersPanel.value.open = true;
  await nextTick();
  fromInput.value.focus();
}
function closeOperations(event) {
  const details = event.currentTarget.closest("details");
  details.open = false;
  details.querySelector("summary").focus();
}
</script>

<template>
  <div class="timeline-content">
    <div class="timeline-label">
      <h2>
        {{
          activeRecordKind === "all"
            ? "全部資料"
            : RECORD_KINDS[activeRecordKind]
        }}
      </h2>
      <small>{{
        activeRecordKind === "event" ? "由舊到新" : "按紀錄日期排列"
      }}</small>
    </div>
    <div class="timeline-context">
      <section class="filter-summary" aria-label="篩選摘要">
        <p>
          <strong>{{ visibleEvents.length }}</strong> /
          {{ kindEvents.length }} 筆
          <span>· 清單與地圖同步篩選</span>
        </p>
        <div v-if="hasFilters" class="filter-summary-conditions">
          <span v-if="filterFrom">{{ filterFrom }} 起</span
          ><span v-if="filterTo">至 {{ filterTo }}</span>
          <button
            v-if="visibleEvents.length"
            type="button"
            class="text-action"
            @click="clearFilters"
          >
            清除篩選
          </button>
        </div>
      </section>
      <label class="timeline-name-control"
        ><input
          type="checkbox"
          aria-label="顯示所有名稱"
          v-model="showAllNames"
        />顯示所有紀錄名稱</label
      >
      <div class="timeline-guide-control">
        <button
          type="button"
          aria-label="捲動導覽"
          :aria-pressed="scrollGuideEnabled"
          @click="toggleScrollGuide"
        >
          {{ scrollGuideEnabled ? "停用捲動導覽" : "啟用捲動導覽" }}</button
        ><small>開啟後，捲動清單會同步聚焦地圖。</small>
      </div>
    </div>
    <div class="event-pick-container">
      <button class="map-pick-action" @click="pickEvent">
        {{
          mapMode === "event"
            ? activeRecordKind === "event"
              ? "請在地圖上點選事件位置"
              : "請在地圖上點選紀錄位置"
            : activeRecordKind === "event"
              ? "地圖選點新增事件"
              : activeRecordKind === "all"
                ? "地圖選點新增紀錄"
                : `地圖選點新增${RECORD_KINDS[activeRecordKind]}`
        }}
      </button>
    </div>
    <details ref="filtersPanel" class="timeline-filters">
      <summary>篩選紀錄{{ hasFilters ? " · 已套用" : "" }}</summary>
      <div class="field-row">
        <label
          >起日<input ref="fromInput" v-model="filterFrom" type="date" /></label
        ><label>迄日<input v-model="filterTo" type="date" /></label>
      </div>
      <p class="hint">依臺灣日期篩選紀錄。</p>
      <p
        v-if="filterFrom && filterTo && filterFrom > filterTo"
        class="error"
        role="alert"
      >
        起日不可晚於迄日
      </p>
    </details>
    <ol class="timeline">
      <li
        v-for="(event, index) in visibleEvents"
        :key="event.id"
        :data-event-id="event.id"
      >
        <article
          class="event-card"
          :aria-label="event.title"
          tabindex="-1"
          :class="[
            { chosen: focusedEventId === event.id },
            'record-kind-' + recordVisual(event).kind,
          ]"
          :style="{ '--record-color': recordVisual(event).color }"
          :aria-current="focusedEventId === event.id ? 'step' : undefined"
        >
          <span v-if="focusedEventId === event.id" class="selection-label"
            >目前選取</span
          >
          <time>{{ dateFormat(event.occurred_at, event.date_precision) }}</time
          ><span v-if="activeRecordKind === 'all'" class="event-type-badge">{{
            recordVisual(event).label
          }}</span>
          <h3>
            <span class="timeline-order" aria-hidden="true">{{
              index + 1
            }}</span
            >{{ event.title }}
          </h3>
          <p v-if="event.description">{{ event.description }}</p>
          <small class="event-coordinates"
            >{{ (event.lat ?? selected.lat).toFixed(5) }},
            {{ (event.lng ?? selected.lng).toFixed(5)
            }}{{ event.lat == null ? " · 沿用地點" : "" }}</small
          ><small v-if="event.photos?.length" class="record-photo-count">{{
            mediaSummary(event)
          }}</small>
        </article>
        <div class="record-actions">
          <details
            class="record-management"
            @keydown.esc.prevent="closeOperations"
          >
            <summary role="button" :aria-label="`紀錄操作：${event.title}`">
              更多操作
            </summary>
            <div class="record-management-actions">
              <button
                :aria-label="`編輯事件：${event.title}`"
                @click="editRecord('event', event)"
              >
                編輯</button
              ><button
                class="danger-text"
                :aria-label="`刪除事件：${event.title}`"
                @click="askDelete('events', event)"
              >
                刪除
              </button>
            </div>
          </details>
        </div>
      </li>
    </ol>
    <section
      v-if="kindEvents.length && !visibleEvents.length"
      class="timeline-empty empty-small"
      role="status"
      aria-label="沒有符合的紀錄"
    >
      <h3>沒有符合的紀錄</h3>
      <p>調整日期，或清除條件查看此分類的全部紀錄。</p>
      <button type="button" @click="clearFilters">清除篩選</button>
    </section>
    <section
      v-if="!kindEvents.length"
      class="timeline-empty empty-small"
      role="status"
      aria-label="尚無此類資料"
    >
      <h3>{{ activeRecordKind === "event" ? "尚無事件" : "尚無此類資料" }}</h3>
      <p>
        新增一筆{{
          activeRecordKind === "all" ? "調查" : RECORD_KINDS[activeRecordKind]
        }}紀錄，保留來源與位置供後續判讀。
      </p>
      <button type="button" @click="openForm('event')">新增此類紀錄</button>
    </section>
  </div>
</template>

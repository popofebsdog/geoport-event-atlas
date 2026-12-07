<script setup>
import { ref, nextTick, useId } from "vue";
import { useWorkspace } from "../composables/workspaceContext";
import { RECORD_KINDS } from "../../shared/records";
const {
  kindEvents,
  workspaceMode,
  activeRecordKind,
  visibleEvents,
  hasFilters,
  filterCategory,
  showAllNames,
  filterFrom,
  filterTo,
  mapMode,
  pickEvent,
  editRecord,
  askDelete,
  openForm,
} = useWorkspace();
const namesId = useId();
const filtersPanel = ref(null),
  fromInput = ref(null);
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
      <table class="timeline-name-control" aria-label="紀錄名稱顯示設定">
        <colgroup>
          <col class="name-checkbox-column" />
          <col />
        </colgroup>
        <tbody>
          <tr>
            <td>
              <input
                :id="`${namesId}-names`"
                type="checkbox"
                aria-label="顯示所有名稱"
                v-model="showAllNames"
              />
            </td>
            <td><label :for="`${namesId}-names`">顯示所有紀錄名稱</label></td>
          </tr>
        </tbody>
      </table>
    </div>
    <div v-if="workspaceMode === 'edit'" class="event-pick-container">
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
    <details
      v-if="workspaceMode === 'edit' && visibleEvents.length"
      class="timeline-management"
    >
      <summary>紀錄管理 · {{ visibleEvents.length }} 筆</summary>
      <ul>
        <li v-for="event in visibleEvents" :key="event.id">
          <span>{{ event.title }}</span>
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
                編輯
              </button>
              <button
                class="danger-text"
                :aria-label="`刪除事件：${event.title}`"
                @click="askDelete('events', event)"
              >
                刪除
              </button>
            </div>
          </details>
        </li>
      </ul>
    </details>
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
      <p v-if="workspaceMode === 'edit'">
        新增一筆{{
          activeRecordKind === "all" ? "調查" : RECORD_KINDS[activeRecordKind]
        }}紀錄，保留來源與位置供後續判讀。
      </p>
      <p v-else>此分類尚無紀錄，可切換新增模式保留來源與位置供後續判讀。</p>
      <button
        v-if="workspaceMode === 'edit'"
        type="button"
        @click="openForm('event')"
      >
        新增此類紀錄
      </button>
    </section>
  </div>
</template>

<style src="../styles/components/event-timeline.css" scoped></style>

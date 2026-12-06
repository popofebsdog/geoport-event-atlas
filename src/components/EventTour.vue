<script setup>
import { computed } from "vue";
import { formatEventTime } from "../lib/timeline";
const props = defineProps({
  events: Array,
  currentId: String,
  reader: Boolean,
  recordKind: { type: String, default: "event" },
  hasInvestigations: Boolean,
  hasEvents: { type: Boolean, default: true },
});
const emit = defineEmits(["select", "read", "investigate"]);
const investigation = computed(() => ["survey", "simulation", "research"].includes(props.recordKind));
const index = computed(() =>
  props.events.findIndex((event) => event.id === props.currentId),
);
const current = computed(() => props.events[index.value]);
function start() {
  if (investigation.value) {
    emit("investigate");
    return;
  }
  emit("read");
}
function step(direction) {
  const next = index.value < 0 ? 0 : index.value + direction;
  if (next >= 0 && next < props.events.length)
    emit("select", props.events[next].id);
}
</script>

<template>
  <section
    class="event-tour"
    :class="{ 'event-tour-reader': reader }"
    :aria-label="reader ? '閱讀時間導覽' : '事件時間導覽'"
  >
    <div class="event-tour-heading">
      <strong v-if="!reader">{{ investigation ? "調查歷程" : "事件歷程" }}</strong
      ><span v-if="current" role="status"
        >第 {{ index + 1 }} / {{ events.length }} 筆</span
      ><span v-else>共 {{ events.length }} 筆 · 由舊到新</span>
    </div>
    <div v-if="!reader" class="event-tour-summary" aria-live="polite">
      <template v-if="current"
        ><div class="event-tour-time">
          <time :datetime="current.occurred_at">{{
            formatEventTime(current.occurred_at, current.date_precision)
          }}</time
          ><small v-if="current.lat == null">沿用地區座標</small>
        </div>
        <strong :title="current.title">{{ current.title }}</strong></template
      >
      <p v-else>依時間順序，逐筆查看事件位置與內容。</p>
    </div>
    <div class="event-tour-actions">
      <button v-if="reader" aria-label="上一筆事件" :disabled="index <= 0" @click="step(-1)">
        上一筆
      </button>
      <button
        v-if="reader"
        class="primary"
        :aria-label="index < 0 ? '事件歷程' : '下一筆事件'"
        :disabled="index === events.length - 1"
        @click="step(1)"
      >
        {{ index < 0 ? "事件歷程" : "下一筆" }}
      </button>
      <button
        v-else
        class="primary"
        :aria-label="investigation ? '調查歷程' : '事件歷程'"
        :disabled="investigation ? !events.length : !hasEvents"
        @click="start"
      >
        {{ investigation ? "調查歷程" : "事件歷程" }}
      </button>
      <button
        v-if="!reader && !investigation"
        aria-label="調查歷程"
        :disabled="!hasInvestigations"
        @click="emit('investigate')"
      >
        調查歷程
      </button>
    </div>
  </section>
</template>

<style src="../styles/components/event-tour.css" scoped></style>

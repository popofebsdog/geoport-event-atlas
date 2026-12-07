<script setup>
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import { recordVisual, formatEventTime } from "../lib/timeline";
import { splitStoredMedia } from "../../shared/photo-media";
const props = defineProps({
  events: { type: Array, default: () => [] },
  currentId: String,
  session: String,
});
const emit = defineEmits(["select"]);
const track = ref(null),
  atStart = ref(true),
  atEnd = ref(true);
let observer;
const currentIndex = computed(() =>
  props.events.findIndex((event) => event.id === props.currentId),
);
function measure() {
  const node = track.value;
  if (!node) return;
  atStart.value = node.scrollLeft <= 1;
  atEnd.value = node.scrollLeft + node.clientWidth >= node.scrollWidth - 1;
}
function page(direction) {
  track.value?.scrollBy({
    left: direction * track.value.clientWidth,
    behavior: "auto",
  });
}
function edge(end) {
  track.value?.scrollTo({
    left: end ? track.value.scrollWidth : 0,
    behavior: "auto",
  });
}
function reveal(index) {
  const node = track.value,
    item = node?.children[index];
  if (!item) return;
  const viewport = node.getBoundingClientRect(),
    card = item.getBoundingClientRect();
  const left = viewport.left + node.clientLeft;
  if (card.left < left || card.right > left + node.clientWidth)
    node.scrollTo({
      left:
        node.scrollLeft +
        card.left +
        card.width / 2 -
        left -
        node.clientWidth / 2,
      behavior: "auto",
    });
}
function revealOnKeyboardFocus(event, index) {
  // Moving a partially visible date during mousedown can cancel its click.
  if (event.currentTarget.matches(":focus-visible")) reveal(index);
}
function focusStep(index) {
  const bounded = Math.min(props.events.length - 1, Math.max(0, index));
  const button = track.value?.children[bounded]?.querySelector("button");
  button?.focus({ preventScroll: true });
  reveal(bounded);
}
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
watch(
  () => props.currentId,
  async () => {
    await nextTick();
    reveal(props.events.findIndex((event) => event.id === props.currentId));
  },
);
watch(
  () => props.events,
  async () => {
    await nextTick();
    measure();
  },
);
onMounted(() => {
  observer = new ResizeObserver(measure);
  observer.observe(track.value);
  measure();
});
onBeforeUnmount(() => observer?.disconnect());
</script>

<template>
  <section class="history-rail" aria-label="歷程時間軸">
    <button
      class="history-page"
      type="button"
      aria-label="上一段履歷"
      :disabled="atStart"
      @click="page(-1)"
    >
      ‹
    </button>
    <ol
      ref="track"
      class="timeline history-track"
      aria-label="履歷紀錄"
      :tabindex="session ? -1 : 0"
      @scroll="measure"
      @keydown.self.right.prevent="page(1)"
      @keydown.self.left.prevent="page(-1)"
      @keydown.self.home.prevent="edge(false)"
      @keydown.self.end.prevent="edge(true)"
    >
      <li
        v-for="(event, index) in events"
        :key="event.id"
        :data-event-id="event.id"
      >
        <article
          class="event-card"
          :aria-label="event.title"
          tabindex="-1"
          :class="[
            { chosen: currentId === event.id },
            'record-kind-' + recordVisual(event).kind,
          ]"
          :style="{ '--record-color': recordVisual(event).color }"
          :aria-current="currentId === event.id ? 'step' : undefined"
        >
          <component
            :is="session ? 'button' : 'div'"
            class="history-entry"
            :type="session ? 'button' : undefined"
            :aria-label="session ? `閱讀紀錄：${event.title}` : undefined"
            :tabindex="
              session
                ? (currentIndex < 0 ? index === 0 : currentIndex === index)
                  ? 0
                  : -1
                : undefined
            "
            @click="session && emit('select', event.id)"
            @focus="revealOnKeyboardFocus($event, index)"
            @keydown.right.prevent="focusStep(index + 1)"
            @keydown.left.prevent="focusStep(index - 1)"
            @keydown.home.prevent="focusStep(0)"
            @keydown.end.prevent="focusStep(events.length - 1)"
          >
            <div class="history-date-row">
              <time>{{
                formatEventTime(event.occurred_at, event.date_precision)
              }}</time>
              <span class="event-type-badge">{{
                recordVisual(event).label
              }}</span>
            </div>
            <h3 :title="event.title">
              <span class="timeline-order" aria-hidden="true">{{
                index + 1
              }}</span
              >{{ event.title }}
            </h3>
          </component>
          <div
            v-if="currentId === event.id || event.photos?.length"
            class="history-card-meta"
          >
            <small v-if="currentId === event.id" class="selection-label"
              >目前選取</small
            >
            <small v-if="event.photos?.length" class="record-photo-count">{{
              mediaSummary(event)
            }}</small>
          </div>
        </article>
      </li>
      <li v-if="!events.length" class="history-no-records">沒有符合的紀錄</li>
    </ol>
    <button
      class="history-page"
      type="button"
      aria-label="下一段履歷"
      :disabled="atEnd"
      @click="page(1)"
    >
      ›
    </button>
  </section>
</template>

<style src="../styles/components/history-rail.css" scoped></style>

<script setup>
import { computed, reactive, ref, watch } from "vue";
import { isStillPhoto } from "../../shared/photo-media.js";

const props = defineProps({
  photos: { type: Array, default: () => [] },
  initialPhotoId: { type: String, default: "" },
});
const leftId = ref(""),
  rightId = ref(""),
  divider = ref(50),
  rightScale = ref(1),
  rightX = ref(0),
  rightY = ref(0),
  version = ref(0),
  canvas = ref(null);
const status = reactive({ left: "loading", right: "loading" });
const eligiblePhotos = computed(() => props.photos.filter(isStillPhoto));
const left = computed(() =>
  eligiblePhotos.value.find((photo) => photo.id === leftId.value),
);
const right = computed(() =>
  eligiblePhotos.value.find((photo) => photo.id === rightId.value),
);
const enoughPhotos = computed(() => eligiblePhotos.value.length >= 2);
const error = computed(() =>
  [
    status.left === "error" ? "左側影像載入失敗" : "",
    status.right === "error" ? "右側影像載入失敗" : "",
  ].filter(Boolean),
);
const loading = computed(
  () => status.left === "loading" || status.right === "loading",
);
const bounded = (value, minimum, maximum, fallback) =>
  value === "" || !Number.isFinite(Number(value))
    ? fallback
    : Math.max(minimum, Math.min(maximum, Number(value)));
const rightTransform = computed(
  () =>
    `translate(${bounded(rightX.value, -100, 100, 0)}%, ${bounded(rightY.value, -100, 100, 0)}%) scale(${bounded(rightScale.value, 0.25, 4, 1)})`,
);
function resetAlignment() {
  rightX.value = rightY.value = 0;
  rightScale.value = 1;
}
watch(
  () => [eligiblePhotos.value, props.initialPhotoId],
  () => {
    if (!eligiblePhotos.value.some((photo) => photo.id === leftId.value))
      leftId.value =
        eligiblePhotos.value.find((photo) => photo.id === props.initialPhotoId)?.id ??
        eligiblePhotos.value[0]?.id ??
        "";
    if (
      !eligiblePhotos.value.some((photo) => photo.id === rightId.value) ||
      rightId.value === leftId.value
    )
      rightId.value =
        eligiblePhotos.value.find((photo) => photo.id !== leftId.value)?.id ?? "";
  },
  { immediate: true },
);
watch(
  leftId,
  () => {
    resetAlignment();
    status.left = "loading";
  },
  { flush: "sync" },
);
watch(
  rightId,
  () => {
    resetAlignment();
    status.right = "loading";
  },
  { flush: "sync" },
);
function imageStatus(side, event, value) {
  if (
    event.currentTarget.dataset.photoId ===
    (side === "left" ? leftId.value : rightId.value)
  )
    status[side] = value;
}
function retry() {
  status.left = status.right = "loading";
  version.value++;
}
function normalizeAlignment() {
  rightScale.value = bounded(rightScale.value, 0.25, 4, 1);
  rightX.value = bounded(rightX.value, -100, 100, 0);
  rightY.value = bounded(rightY.value, -100, 100, 0);
}
function dragDivider(event) {
  if (event.type === "pointerdown" && event.button !== 0) return;
  if (event.type === "pointerdown")
    event.currentTarget.setPointerCapture(event.pointerId);
  if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
  const bounds = canvas.value.getBoundingClientRect();
  divider.value = Math.round(
    bounded(((event.clientX - bounds.left) / bounds.width) * 100, 0, 100, 50),
  );
}
function stopDivider(event) {
  if (event.currentTarget.hasPointerCapture(event.pointerId))
    event.currentTarget.releasePointerCapture(event.pointerId);
}
</script>

<template>
  <section class="image-comparison" role="region" aria-label="影像滑桿比較">
    <p class="comparison-disclaimer">
      僅供視覺比對，未經地理配準；影像日期與拍攝角度可能不同，不能據此作測量或災害判定。
    </p>
    <div v-if="!enoughPhotos" class="comparison-empty" role="status">
      <h3>至少需要兩張專案照片才能比較</h3>
      <p>請在此專案的紀錄中新增照片，再回到影像比較。</p>
    </div>
    <template v-else>
      <div class="comparison-selectors">
        <label
          >左側影像<select v-model="leftId" aria-label="左側影像">
            <option
              v-for="photo in eligiblePhotos"
              :key="photo.id"
              :value="photo.id"
              :disabled="photo.id === rightId"
            >
              {{ photo.label }}
            </option>
          </select></label
        >
        <label
          >右側影像<select v-model="rightId" aria-label="右側影像">
            <option
              v-for="photo in eligiblePhotos"
              :key="photo.id"
              :value="photo.id"
              :disabled="photo.id === leftId"
            >
              {{ photo.label }}
            </option>
          </select></label
        >
      </div>
      <div v-if="error.length" class="comparison-errors" role="alert">
        <p v-for="message in error" :key="message">{{ message }}</p>
        <button type="button" @click="retry">重新載入影像</button>
      </div>
      <p v-else-if="loading" class="comparison-loading" role="status">
        正在載入比較影像…
      </p>
      <div
        ref="canvas"
        class="comparison-canvas"
        :aria-busy="loading"
        :style="{ '--divider': `${divider}%` }"
      >
        <img
          v-if="left"
          v-show="status.left !== 'error'"
          :key="`${left.id}-${version}`"
          class="comparison-image"
          :src="left.src"
          :data-photo-id="left.id"
          alt="比較左圖"
          draggable="false"
          @load="imageStatus('left', $event, 'ready')"
          @error="imageStatus('left', $event, 'error')"
        />
        <div
          class="comparison-right-clip"
          :style="{ clipPath: `inset(0 0 0 ${divider}%)` }"
        >
          <img
            v-if="right"
            v-show="status.right !== 'error'"
            :key="`${right.id}-${version}`"
            class="comparison-image"
            :src="right.src"
            :data-photo-id="right.id"
            :style="{ transform: rightTransform }"
            alt="比較右圖"
            draggable="false"
            @load="imageStatus('right', $event, 'ready')"
            @error="imageStatus('right', $event, 'error')"
          />
        </div>
        <span class="comparison-side comparison-left-label" aria-hidden="true"
          >左圖</span
        ><span class="comparison-side comparison-right-label" aria-hidden="true"
          >右圖</span
        >
        <span
          class="comparison-divider"
          aria-hidden="true"
          @pointerdown.prevent="dragDivider"
          @pointermove="dragDivider"
          @pointerup="stopDivider"
          @pointercancel="stopDivider"
          ><span>↔</span></span
        >
      </div>
      <label class="comparison-slider"
        >影像比較分隔位置<input
          v-model.number="divider"
          type="range"
          min="0"
          max="100"
          step="1"
        /><span class="comparison-percent" aria-hidden="true"
          >{{ divider }}%</span
        ></label
      >
      <details class="comparison-alignment">
        <summary>手動對齊右圖</summary>
        <p>以共同畫布為基準調整右圖；這些調整只作用於目前畫面。</p>
        <div class="comparison-alignment-fields">
          <label
            >右圖縮放<input
              v-model.number="rightScale"
              type="number"
              min="0.25"
              max="4"
              step="0.1"
              @change="normalizeAlignment"
          /></label>
          <label
            >右圖水平位移（%）<input
              v-model.number="rightX"
              type="number"
              min="-100"
              max="100"
              step="1"
              @change="normalizeAlignment"
          /></label>
          <label
            >右圖垂直位移（%）<input
              v-model.number="rightY"
              type="number"
              min="-100"
              max="100"
              step="1"
              @change="normalizeAlignment"
          /></label>
        </div>
        <button type="button" @click="resetAlignment">復原對齊</button>
      </details>
    </template>
  </section>
</template>

<style src="../styles/components/image-comparison.css" scoped></style>

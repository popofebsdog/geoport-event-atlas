<script setup>
import {
  ref,
  computed,
  watch,
  nextTick,
  defineAsyncComponent,
  onMounted,
  onBeforeUnmount,
} from "vue";
import { useWorkspace } from "../composables/workspaceContext";
import { api, photoUrl, pdfUrl } from "../services/api";
import { linkedMedia, pdfPage } from "../lib/media";
import { RECORD_KINDS, recordKind } from "../../shared/records";
import { splitStoredMedia } from "../../shared/photo-media.js";
import EventTour from "./EventTour.vue";
const PdfPreview = defineAsyncComponent(() => import("./PdfPreview.vue"));
const ImageComparison = defineAsyncComponent(
  () => import("./ImageComparison.vue"),
);
const {
  activeEvent,
  pendingEvent,
  historyEvents,
  activeRecordKind,
  events,
  readerWide,
  readTourEvent,
  dateFormat,
  closeReader,
} = useWorkspace();
const readerDialog = ref(null),
  previewFrame = ref(null),
  embedSlow = ref(false),
  embedLoading = ref(false),
  previewVersion = ref(0),
  readerTab = ref("link"),
  mediaError = ref(""),
  mediaVersion = ref(0),
  detectedMedia = ref(null);
const photoIndex = ref(0);
const currentPhoto = computed(() => storedMedia.value.photos[photoIndex.value]);
let swipeStart = null;
const activeMedia = computed(() => {
  const initial = linkedMedia(activeEvent.value?.url);
  return detectedMedia.value
    ? {
        ...initial,
        ...detectedMedia.value,
        page: pdfPage(activeEvent.value?.url),
      }
    : initial;
});
const previewKey = computed(() =>
  JSON.stringify([
    activeEvent.value?.id,
    activeMedia.value.kind,
    activeMedia.value.src,
    previewVersion.value,
  ]),
);
let embedTimer;
function clearEmbedTimer() {
  clearTimeout(embedTimer);
  embedTimer = null;
}
watch(previewFrame, (frame) => {
  clearEmbedTimer();
  embedSlow.value = false;
  if (!frame) return;
  embedLoading.value = true;
  const key = frame.dataset.previewKey;
  embedTimer = setTimeout(() => {
    if (previewFrame.value !== frame || previewKey.value !== key) return;
    embedLoading.value = false;
    embedSlow.value = true;
  }, 12000);
});
function previewLoaded(event) {
  if (
    event.currentTarget !== previewFrame.value ||
    event.currentTarget.dataset.previewKey !== previewKey.value
  )
    return;
  clearEmbedTimer();
  embedLoading.value = false;
  embedSlow.value = false;
}
const hasReaderLink = computed(() => activeMedia.value.kind !== "none");
const storedMedia = computed(() => splitStoredMedia(activeEvent.value));
const activeAssets = computed(() =>
  readerTab.value === "animations"
    ? storedMedia.value.animations
    : readerTab.value === "media"
      ? storedMedia.value.unknown
      : storedMedia.value.photos,
);
const assetLabel = computed(() =>
  readerTab.value === "animations"
    ? "GIF動畫"
    : readerTab.value === "media"
      ? "媒體"
      : "照片",
);
const comparisonPhotos = computed(() =>
  events.value.flatMap((event) =>
    splitStoredMedia(event).photos.map((photo, index) => ({
      ...photo,
      src: photoUrl(photo.id),
      label: `${event.title}・照片 ${index + 1}・${dateFormat(event.occurred_at, event.date_precision)}`,
    })),
  ),
);
watch(readerTab, () => {
  mediaError.value = "";
  mediaVersion.value++;
});
function assetError(event) {
  const { mediaTab, photoId, recordId, version } = event.currentTarget.dataset;
  if (
    mediaTab === readerTab.value &&
    recordId === String(activeEvent.value?.id ?? "") &&
    version === String(mediaVersion.value) &&
    activeAssets.value.some((media) => media.id === photoId) &&
    (readerTab.value !== "photos" || currentPhoto.value?.id === photoId)
  )
    mediaError.value = `${assetLabel.value}載入失敗，請稍後重試。`;
}
function changePhoto(index) {
  if (
    index < 0 ||
    index >= storedMedia.value.photos.length ||
    index === photoIndex.value
  )
    return;
  photoIndex.value = index;
  mediaVersion.value++;
  mediaError.value = "";
}
function startSwipe(event) {
  if (event.pointerType !== "touch" || !event.isPrimary) return;
  swipeStart = {
    id: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    recordId: activeEvent.value?.id,
    version: mediaVersion.value,
  };
  event.currentTarget.setPointerCapture(event.pointerId);
}
function finishSwipe(event) {
  const start = swipeStart;
  swipeStart = null;
  if (
    !start ||
    start.id !== event.pointerId ||
    start.recordId !== activeEvent.value?.id ||
    start.version !== mediaVersion.value
  )
    return;
  const dx = event.clientX - start.x,
    dy = event.clientY - start.y;
  if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.25)
    changePhoto(photoIndex.value + (dx < 0 ? 1 : -1));
}
function reloadPreview() {
  clearEmbedTimer();
  embedSlow.value = false;
  embedLoading.value = true;
  mediaError.value = "";
  previewVersion.value++;
}
watch(activeEvent, async (event, previous) => {
  mediaVersion.value++;
  if (!event) return;
  mediaError.value = "";
  if (event.id !== previous?.id || event.url !== previous?.url) {
    detectedMedia.value = null;
    previewVersion.value = 0;
  }
  const initial = linkedMedia(event.url);
  const media = splitStoredMedia(event);
  photoIndex.value =
    event.id === previous?.id
      ? Math.min(photoIndex.value, Math.max(0, media.photos.length - 1))
      : 0;
  readerTab.value =
    initial.kind !== "none"
      ? "link"
      : media.photos.length
        ? "photos"
        : media.animations.length
          ? "animations"
          : media.unknown.length
            ? "media"
            : "photos";
  // A refreshed row is not a new iframe load. Its DOM lifecycle owns this state.
  if (!["web", "drive"].includes(initial.kind))
    embedLoading.value = initial.kind === "image";
  if (initial.kind === "web")
    api(`/events/${event.id}/media`)
      .then((result) => {
        if (
          activeEvent.value?.id === event.id &&
          activeEvent.value?.url === event.url &&
          result.verified
        ) {
          detectedMedia.value = result;
          if (["pdf", "external"].includes(result.kind))
            embedLoading.value = false;
        }
      })
      .catch(() => {});
  await nextTick();
  const focused = document.activeElement;
  if (
    focused?.closest(
      '.history-navigation [role="tab"], .history-rail button',
    ) ||
    (readerDialog.value?.contains(focused) &&
      focused?.matches(".event-tour-reader button:enabled"))
  )
    return;
  readerDialog.value
    ?.querySelector('[aria-label="關閉事件網頁"]')
    ?.focus({ preventScroll: true });
});
watch(pendingEvent, async (pending) => {
  if (!pending || activeEvent.value) return;
  await nextTick();
  if (
    document.activeElement?.closest(
      '.history-navigation [role="tab"], .history-rail button',
    )
  )
    return;
  readerDialog.value
    ?.querySelector('[aria-label="關閉事件網頁"]')
    ?.focus({ preventScroll: true });
});
function escapeReader(event) {
  if (
    event.key === "Escape" &&
    (activeEvent.value || pendingEvent.value) &&
    !document.querySelector("dialog[open]")
  )
    closeReader();
}
onMounted(() => document.addEventListener("keydown", escapeReader));
onBeforeUnmount(() => {
  clearEmbedTimer();
  document.removeEventListener("keydown", escapeReader);
});
</script>

<template>
  <section
    v-if="activeEvent || pendingEvent"
    ref="readerDialog"
    class="reader-dialog"
    :class="{ 'reader-wide': readerWide }"
    role="dialog"
    aria-modal="false"
    aria-label="事件網頁閱讀區"
    :aria-busy="!!pendingEvent"
  >
    <section v-if="!activeEvent" class="reader reader-pending">
      <p role="status">正在前往紀錄位置…</p>
      <button type="button" aria-label="關閉事件網頁" @click="closeReader">
        取消
      </button>
    </section>
    <section
      v-else
      class="reader"
      :class="{
        'reader-text-only':
          readerTab !== 'compare' &&
          !hasReaderLink &&
          !activeEvent.photos?.length,
      }"
    >
      <header>
        <div>
          <time>{{
            dateFormat(activeEvent.occurred_at, activeEvent.date_precision)
          }}</time>
          <h2>{{ activeEvent.title }}</h2>
        </div>
        <div class="reader-actions">
          <button @click="readerWide = !readerWide" :aria-expanded="readerWide">
            {{ readerWide ? "縮回閱讀區" : "展開閱讀區" }}</button
          ><button @click="closeReader" aria-label="關閉事件網頁">×</button>
        </div>
      </header>
      <EventTour
        v-if="historyEvents.length > 1"
        reader
        :events="historyEvents"
        :current-id="pendingEvent?.id || activeEvent.id"
        :record-kind="activeRecordKind"
        @select="readTourEvent"
      />
      <p v-if="pendingEvent" class="reader-navigation-status" role="status">
        正在前往紀錄位置…
      </p>
      <details
        class="reader-event-info"
        :open="!hasReaderLink && !activeEvent.photos?.length"
      >
        <summary>
          紀錄資料 · {{ RECORD_KINDS[recordKind(activeEvent)] }}
        </summary>
        <p v-if="activeEvent.description" class="reader-description">
          {{ activeEvent.description }}
        </p>
        <div class="reader-record-meta">
          <span v-if="activeEvent.lat != null"
            >{{ activeEvent.lat.toFixed(5) }},
            {{ activeEvent.lng.toFixed(5) }}</span
          ><span v-else>沿用地點座標</span>
        </div>
        <p v-if="activeEvent.source" class="reader-source">
          資料來源：{{ activeEvent.source }}
        </p>
        <dl class="reader-audit">
          <dt>建立時間</dt>
          <dd>{{ dateFormat(activeEvent.created_at) }}</dd>
          <dt>最後修改</dt>
          <dd>
            {{
              activeEvent.updated_at
                ? dateFormat(activeEvent.updated_at)
                : "舊紀錄未記錄"
            }}
          </dd>
        </dl>
      </details>
      <div class="reader-tabs" role="group" aria-label="閱讀內容">
        <button
          v-if="hasReaderLink"
          :aria-pressed="readerTab === 'link'"
          @click="readerTab = 'link'"
        >
          {{ activeMedia.kind === "image" ? "連結圖片" : "網頁" }}</button
        ><button
          v-if="storedMedia.photos.length || !activeEvent.photos?.length"
          :aria-pressed="readerTab === 'photos'"
          @click="readerTab = 'photos'"
        >
          照片（{{ storedMedia.photos.length }}）
        </button>
        <button
          v-if="storedMedia.animations.length"
          :aria-pressed="readerTab === 'animations'"
          @click="readerTab = 'animations'"
        >
          GIF動畫（{{ storedMedia.animations.length }}）
        </button>
        <button
          v-if="storedMedia.unknown.length"
          :aria-pressed="readerTab === 'media'"
          @click="readerTab = 'media'"
        >
          媒體（{{ storedMedia.unknown.length }}）
        </button>
        <button
          v-if="storedMedia.photos.length"
          :aria-pressed="readerTab === 'compare'"
          @click="readerTab = 'compare'"
        >
          照片比較
        </button>
      </div>
      <p
        v-if="mediaError && readerTab !== 'compare'"
        role="alert"
        class="error"
      >
        {{ mediaError }}
      </p>
      <ImageComparison
        v-if="readerTab === 'compare'"
        class="reader-comparison-pane"
        :photos="comparisonPhotos"
        :initial-photo-id="storedMedia.photos[0]?.id || ''"
      />
      <section
        v-else-if="readerTab === 'photos'"
        class="reader-photo-pane photo-slideshow"
        role="region"
        aria-label="照片幻燈片"
        tabindex="0"
        @keydown.left.prevent="changePhoto(photoIndex - 1)"
        @keydown.right.prevent="changePhoto(photoIndex + 1)"
      >
        <div
          class="photo-stage"
          @pointerdown="startSwipe"
          @pointerup="finishSwipe"
          @pointercancel="swipeStart = null"
        >
          <img
            v-if="currentPhoto"
            :key="`${activeEvent.id}:${currentPhoto.id}:${mediaVersion}`"
            :src="photoUrl(currentPhoto.id)"
            :alt="`${activeEvent.title}・照片 ${photoIndex + 1}`"
            :data-media-tab="readerTab"
            :data-photo-id="currentPhoto.id"
            :data-record-id="activeEvent.id"
            :data-version="mediaVersion"
            :draggable="false"
            @error="assetError"
          />
          <p v-else class="hint">此紀錄尚無照片。</p>
        </div>
        <div v-if="storedMedia.photos.length > 1" class="photo-navigation">
          <button
            type="button"
            aria-label="上一張照片"
            :disabled="photoIndex === 0"
            @click="changePhoto(photoIndex - 1)"
          >
            上一張
          </button>
          <span role="status" aria-live="polite"
            >第 {{ photoIndex + 1 }} / {{ storedMedia.photos.length }} 張</span
          >
          <button
            type="button"
            aria-label="下一張照片"
            :disabled="photoIndex === storedMedia.photos.length - 1"
            @click="changePhoto(photoIndex + 1)"
          >
            下一張
          </button>
        </div>
      </section>
      <div
        v-else-if="['animations', 'media'].includes(readerTab)"
        class="event-photos"
        :class="{
          'reader-animation-pane': readerTab === 'animations',
          'reader-unknown-pane': readerTab === 'media',
        }"
      >
        <img
          v-for="(photo, index) in activeAssets"
          :key="`${activeEvent.id}:${photo.id}:${mediaVersion}`"
          :src="photoUrl(photo.id)"
          :alt="`${activeEvent.title}・${assetLabel} ${index + 1}`"
          :data-media-tab="readerTab"
          :data-photo-id="photo.id"
          :data-record-id="activeEvent.id"
          :data-version="mediaVersion"
          loading="lazy"
          @error="assetError"
        />
      </div>
      <div v-else class="reader-web-pane">
        <div v-if="activeMedia.kind === 'external'" class="external-fallback">
          <h3>
            {{
              activeMedia.reason === "http"
                ? "此來源使用 HTTP 網址"
                : activeMedia.reason === "file"
                  ? "此檔案請使用原始連結開啟"
                  : "此網站限制內嵌顯示"
            }}
          </h3>
          <p>
            {{
              activeMedia.reason === "http"
                ? "此來源需在原網站開啟，以保留來源的連線方式。"
                : activeMedia.reason === "file"
                  ? "這個檔案格式尚不支援直接預覽，可在原網站或合適的閱讀工具開啟。"
                  : "原網站只允許從自己的頁面顯示內容，請在新分頁閱讀完整資料。"
            }}
          </p>
          <a
            class="button primary"
            :href="activeMedia.src"
            target="_blank"
            rel="noopener noreferrer"
            >開啟原網站</a
          >
        </div>
        <PdfPreview
          v-if="activeMedia.kind === 'pdf'"
          :key="activeEvent.id"
          :url="pdfUrl(activeEvent.id)"
          :source="activeMedia.src"
          :initial-page="activeMedia.page"
        />
        <div v-if="activeMedia.kind === 'drive'" class="drive-help">
          <p class="hint">
            若顯示「需要存取權」，請將原檔設為「知道連結的任何人／檢視者」，再重新載入。也可直接上傳照片。
          </p>
          <button v-if="!embedSlow" type="button" @click="reloadPreview">
            重新載入預覽
          </button>
        </div>
        <details v-if="activeMedia.kind === 'web'" class="external-help">
          <summary>網頁無法顯示？</summary>
          <p>部分網站限制其他平台內嵌。可在原網站閱讀，或改用照片記錄。</p>
          <a
            class="button"
            :href="activeMedia.src"
            target="_blank"
            rel="noopener noreferrer"
            >開啟原網站</a
          >
        </details>
        <section
          v-if="embedSlow && ['web', 'drive'].includes(activeMedia.kind)"
          class="embed-slow"
          role="status"
        >
          <strong>來源回應較慢</strong>
          <p>仍在等待來源網站，可重新載入，或在原網站閱讀。</p>
          <div class="embed-slow-actions">
            <button type="button" @click="reloadPreview">重新載入預覽</button>
            <a :href="activeMedia.src" target="_blank" rel="noopener noreferrer"
              >開啟原網站</a
            >
          </div>
        </section>
        <p
          v-if="
            embedLoading && ['web', 'drive', 'image'].includes(activeMedia.kind)
          "
          role="status"
          class="hint"
        >
          正在載入事件網頁…
        </p>
        <img
          v-if="activeMedia.kind === 'image'"
          class="linked-photo"
          :src="activeMedia.src"
          :alt="activeEvent.title"
          referrerpolicy="no-referrer"
          @load="embedLoading = false"
          @error="
            embedLoading = false;
            mediaError = '圖片無法載入，請確認連結公開，或改用上傳照片。';
          "
        />
        <iframe
          v-else-if="['web', 'drive'].includes(activeMedia.kind)"
          ref="previewFrame"
          :key="previewKey"
          :data-preview-key="previewKey"
          :src="activeMedia.src"
          :title="activeEvent.title"
          sandbox="allow-scripts allow-same-origin"
          referrerpolicy="no-referrer"
          @load="previewLoaded"
        ></iframe>
      </div>
    </section>
  </section>
</template>

<style src="../styles/components/event-reader.css" scoped></style>

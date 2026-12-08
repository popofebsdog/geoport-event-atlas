<script setup>
import { computed, useId, ref, watch, nextTick } from "vue";
import { useWorkspace } from "../composables/workspaceContext";
import { RECORD_KINDS } from "../../shared/records";
import Challenge from "./Challenge.vue";
const {
  dialog,
  formKind,
  editingId,
  busy,
  photoBusy,
  retryPending,
  closeForm,
  cleanForm,
  save,
  validateRecordLocation,
  clearCoordinatePreview,
  date,
  time,
  recordKind,
  selectGifs,
  title,
  crs,
  lat,
  lng,
  east,
  north,
  name,
  description,
  mediaDescription,
  importMethod,
  source,
  url,
  photos,
  coordinatePreview,
  previewMapEl,
  adminKey,
  token,
  challengeKey,
  canSubmit,
  notice,
  locateCoordinates,
  selectPhotos,
  photoSource,
} = useWorkspace();
const editorHeading = computed(() => {
  if (formKind.value === "project")
    return (editingId.value ? "編輯" : "建立") + "地區專案";
  if (recordKind.value === "event")
    return editingId.value ? "編輯事件" : "新增時間軸事件";
  return (editingId.value ? "編輯" : "新增") + RECORD_KINDS[recordKind.value];
});
const importMethodId = useId();
const step = ref(1), stepHeading = ref(null);
const steps = ["基本內容", "時間與地點", "匯入內容"];
watch([formKind, editingId], () => { step.value = 1; });
async function changeStep(next) {
  if (busy.value || photoBusy.value) return;
  if (!retryPending.value) notice.value = "";
  if (step.value === 2) clearCoordinatePreview();
  step.value = next;
  await nextTick();
  stepHeading.value?.focus();
}
function nextStep() {
  if (busy.value || photoBusy.value) return;
  if (retryPending.value) return changeStep(Math.min(3, step.value + 1));
  if (step.value === 1 && !title.value.trim()) {
    notice.value = "請填寫標題";
    dialog.value.querySelector("input")?.focus();
    return;
  }
  if (!dialog.value.querySelector("form").reportValidity()) return;
  if (step.value === 2 && !validateRecordLocation()) return;
  changeStep(Math.min(3, step.value + 1));
}
function submitForm() {
  if (formKind.value === "event" && step.value < 3) return nextStep();
  if (canSubmit.value) save();
}
</script>

<template>
  <dialog
    ref="dialog"
    @close="cleanForm"
    @cancel="(busy || photoBusy) && $event.preventDefault()"
  >
    <form @submit.prevent="submitForm">
      <div class="dialog-heading">
        <div>
          <h2>{{ editorHeading }}</h2>
        </div>
        <button
          type="button"
          :disabled="busy || photoBusy"
          @click="closeForm"
          aria-label="關閉表單"
        >
          ×
        </button>
      </div>
      <template v-if="formKind === 'event'">
        <ol class="record-steps" aria-label="填寫步驟">
          <li v-for="(label, index) in steps" :key="label" :aria-current="step === index + 1 ? 'step' : undefined">
            <span>{{ index + 1 }}</span>{{ label }}
          </li>
        </ol>
        <h3 ref="stepHeading" class="record-step-heading" tabindex="-1">{{ steps[step - 1] }}</h3>
      </template>
      <fieldset v-if="formKind === 'event' && step === 1" class="record-step-fields" :disabled="busy || retryPending">
        <label
          >標題<input
            v-model="title"
            required
            maxlength="160"
            placeholder="為這筆紀錄取個標題"
        /></label>
          <label
            >主類型<select v-model="recordKind" aria-label="主類型">
              <option
                v-for="(label, key) in RECORD_KINDS"
                :key="key"
                :value="key"
              >
                {{ label }}
              </option>
            </select></label
          >
        <label
          >主敘述<textarea
            v-model="description"
            maxlength="5000"
            rows="4"
            placeholder="記錄事件、調查或分析的主要內容"
          ></textarea>
        </label>

      </fieldset>
      <section
        v-if="formKind === 'project' || (formKind === 'event' && step === 2)"
        class="record-information"
      >
        <fieldset class="record-step-fields" :disabled="formKind === 'event' && (busy || retryPending)">
        <template v-if="formKind === 'event'">
          <div class="field-row event-metadata-row">
            <label>日期（選填）<input v-model="date" type="date" /></label>
            <label
              >時間（選填，臺灣 UTC+8）<input v-model="time" type="time"
            /></label>
          </div>
          <p class="hint">
            只有日期時請將時間留白；未記錄日期的調查或分析資料可兩欄皆留白。
          </p>
          <p class="coordinate-heading">事件座標</p>
          <p class="hint">
            預填所屬地點座標，可修改為實際位置；兩欄留白則沿用地點。
          </p>
        </template>

        <label
          >座標系統<select v-model="crs">
            <option value="wgs84">WGS84 經緯度</option>
            <option value="twd97">TWD97 / TM2 121（EPSG:3826）</option>
          </select></label
        >
        <div v-if="crs === 'wgs84'" class="field-row">
          <label
            >緯度 Latitude<input
              v-model="lat"
              :required="formKind === 'project'"
              type="number"
              step="any"
              min="-90"
              max="90"
              placeholder="24.165" /></label
          ><label
            >經度 Longitude<input
              v-model="lng"
              :required="formKind === 'project'"
              type="number"
              step="any"
              min="-180"
              max="180"
              placeholder="121.565"
          /></label>
        </div>
        <div v-else class="field-row">
          <label
            >X 東向（公尺）<input
              v-model="east"
              :required="formKind === 'project'"
              type="number"
              step="any" /></label
          ><label
            >Y 北向（公尺）<input
              v-model="north"
              :required="formKind === 'project'"
              type="number"
              step="any"
          /></label>
        </div>
        <button type="button" class="wide" @click="locateCoordinates">
          定位座標
        </button>
        <div v-if="coordinatePreview" class="coordinate-preview">
          <div
            ref="previewMapEl"
            class="coordinate-map"
            aria-label="座標定位預覽"
          ></div>
          <p class="hint">
            {{ coordinatePreview.lat.toFixed(6) }},
            {{ coordinatePreview.lng.toFixed(6) }}
          </p>
        </div>

        <label v-if="formKind === 'project'" class="project-name-field"
          >地區名稱<input
            v-model="name"
            required
            maxlength="100"
            placeholder="例如：太魯閣・燕子口"
        /></label>
        <label v-else
          >資料來源（選填）<input
            v-model="source"
            maxlength="200"
            placeholder="提供單位、報告名稱或現地調查"
        /></label>
      </fieldset>
      </section>
        <section v-if="formKind === 'event' && step === 3" class="record-import" aria-label="匯入內容">
          <fieldset class="record-step-fields" :disabled="busy || retryPending">
          <div class="record-import-method">
            <label :for="importMethodId">匯入類型</label>
            <select
              :id="importMethodId"
              v-model="importMethod"
              :disabled="busy || photoBusy"
              aria-describedby="import-method-help"
            >
              <option value="url">網址</option>
              <option value="photos">照片／GIF</option>
              <option value="tif" disabled>TIF照片（尚未開放）</option>
            </select>
          </div>
          <p id="import-method-help" class="hint">
            TIF照片尚未開放匯入；目前照片與GIF僅供展示。
          </p>
          <label v-if="importMethod === 'url'"
            >介紹網頁／圖片／雲端檔案網址（選填）<input
              v-model="url"
              type="url"
              maxlength="2048"
              pattern="https?://.*"
              placeholder="https://... 或 http://..."
          /></label>
          <template v-else-if="importMethod === 'photos'">
            <label
              >上傳照片（最多 5 張）<input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                :disabled="photoBusy || busy"
                @change="selectPhotos"
            /></label>
            <p class="hint">
              JPEG、PNG、WebP，原始照片每張10 MB內；自動縮圖後上傳。
            </p>
            <label
              >上傳 GIF 動畫<input
                type="file"
                accept="image/gif"
                :disabled="photoBusy || busy"
                @change="selectGifs"
            /></label>
            <p class="hint">GIF保留動畫，單檔1 MB內；與照片合計最多5項。</p>
            <p v-if="photoBusy" role="status">正在處理照片…</p>
            <div class="photo-thumbnails">
              <figure v-for="(photo, index) in photos" :key="photo">
                <img
                  :src="photoSource(photo)"
                  :alt="`附件 ${index + 1} 預覽`"
                />
                <button
                  type="button"
                  :disabled="busy || photoBusy"
                  @click="photos.splice(index, 1)"
                  :aria-label="`移除附件 ${index + 1}`"
                >
                  移除
                </button>
              </figure>
            </div>
            <label
              >匯入內容補充說明<textarea
                v-model="mediaDescription"
                maxlength="5000"
                rows="3"
                placeholder="說明匯入的內容、拍攝條件或閱讀重點"
              ></textarea>
            </label>
          </template>
          </fieldset>
        </section>
      <template v-if="formKind === 'project' || step === 3">
      <label
        >管理員金鑰<input
          v-model="adminKey"
          type="password"
          required
          autocomplete="off"
          placeholder="輸入管理員金鑰"
      /></label>
      <Challenge
        v-if="formKind && !editingId"
        :key="challengeKey"
        @token="token = $event"
      />
      </template>
      <p v-if="notice" role="alert" class="error">{{ notice }}</p>
      <p v-if="formKind === 'event' && retryPending" role="status" class="record-save-status">
        保存結果尚未確認，內容已保留，請重試確認；關閉不會撤銷可能已完成的保存。
      </p>
      <p v-if="formKind === 'project' || step === 3" class="hint">送出後立即公開。請勿填入私人住址或聯絡資料。</p>
      <div class="form-footer">
        <button type="button" :disabled="busy || photoBusy" @click="closeForm">取消</button>
        <button v-if="formKind === 'event' && step > 1" type="button" :disabled="busy || photoBusy" @click="changeStep(step - 1)">上一步</button>
        <button v-if="formKind === 'event' && step < 3" type="submit" class="primary" :disabled="busy || photoBusy">下一步</button>
        <button v-else class="primary" :disabled="!canSubmit">
          {{ busy ? "儲存中…" : retryPending && formKind === "event" ? "重試保存" : editingId ? "儲存修改" : "儲存並公開" }}
        </button>
      </div>
    </form>
  </dialog>
</template>

<style src="../styles/components/record-editor.css" scoped></style>

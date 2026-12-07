<script setup>
import {
  ref,
  computed,
  nextTick,
  useId,
  onMounted,
  onBeforeUnmount,
  watch,
} from "vue";
import AtlasIcon from "./AtlasIcon.vue";
import GeologyLegend from "./GeologyLegend.vue";
import "../styles/map-context.css";
const props = defineProps({
  modelValue: String,
  annotations: Boolean,
  canAnnotate: { type: Boolean, default: true },
  annotationsOpen: Boolean,
  showAnnotations: Boolean,
  count: Number,
  eventCount: Number,
  disabled: Boolean,
  showAllNames: Boolean,
  followAnnotations: Boolean,
  features: { type: Array, default: () => [] },
  hiddenFeatureIds: { type: [Set, Array], default: () => [] },
  terrainMode: { type: String, default: "2d" },
  externalLayers: { type: Array, default: () => [] },
});
const emit = defineEmits([
  "update:modelValue",
  "update:showAllNames",
  "update:followAnnotations",
  "update:terrainMode",
  "toggle-feature",
  "update:showAnnotations",
  "manage",
  "open-panel",
  "toggle-external",
  "opacity-external",
  "retry-external",
]);
function featureVisible(id) {
  return !(props.hiddenFeatureIds instanceof Set
    ? props.hiddenFeatureIds.has(id)
    : props.hiddenFeatureIds.includes(id));
}
const open = ref(""),
  panel = ref(null);
const layerTab = ref(props.annotations ? "annotations" : "geology");
const tabList = ref(null),
  tabId = useId();
const layerTabs = computed(() => [
  ...(props.annotations ? [{ id: "annotations", name: "標註" }] : []),
  { id: "geology", name: "地質資料" },
]);
function tabKeydown(event, index) {
  const last = layerTabs.value.length - 1;
  const next = {
    ArrowRight: (index + 1) % (last + 1),
    ArrowLeft: (index + last) % (last + 1),
    Home: 0,
    End: last,
  }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  layerTab.value = layerTabs.value[next].id;
  nextTick(() =>
    tabList.value?.querySelector('[aria-selected="true"]')?.focus(),
  );
}
function togglePanel(name) {
  open.value = open.value === name ? "" : name;
  if (open.value) emit("open-panel");
}
function createAnnotation() {
  if (!props.canAnnotate || props.disabled) return;
  open.value = "";
  emit("manage");
}
function outside(event) {
  if (!panel.value?.contains(event.target)) open.value = "";
}
function escape(event) {
  if (event.key === "Escape") open.value = "";
}
watch(
  () => props.disabled,
  (value) => {
    if (value) open.value = "";
  },
);
watch(
  () => props.terrainMode,
  () => {
    open.value = "";
  },
);
onMounted(() => {
  document.addEventListener("pointerdown", outside);
  document.addEventListener("keydown", escape);
});
onBeforeUnmount(() => {
  document.removeEventListener("pointerdown", outside);
  document.removeEventListener("keydown", escape);
});
</script>
<template>
  <section
    ref="panel"
    class="map-layer-controls"
    aria-label="地圖圖層控制"
    @click.stop
    @dblclick.stop
    @pointerdown.stop
  >
    <div class="map-tool-buttons" role="group" aria-label="地圖工具">
      <button
        class="map-tool-button"
        aria-label="地圖底圖"
        :aria-expanded="open === 'basemap'"
        :disabled="disabled"
        @click="togglePanel('basemap')"
      >
        <AtlasIcon name="map" /><span>底圖</span>
      </button>
      <button
        v-if="annotations || externalLayers.length"
        class="map-tool-button"
        aria-label="地圖圖層"
        :aria-expanded="open === 'layers'"
        :disabled="disabled"
        @click="togglePanel('layers')"
      >
        <AtlasIcon name="layers" /><span>圖層</span>
      </button>
      <button
        v-if="annotations && canAnnotate"
        class="map-tool-button"
        aria-label="建立標註"
        :aria-expanded="annotationsOpen"
        :disabled="disabled"
        @click="createAnnotation"
      >
        <AtlasIcon name="plus" /><span>建立標註</span>
      </button>
    </div>
    <div v-if="open" class="layer-popover">
      <div class="flex items-center justify-between gap-3">
        <h2 class="text-base font-semibold">
          {{ open === "basemap" ? "地圖底圖" : "地圖圖層" }}
        </h2>
        <button
          class="icon-button"
          :aria-label="open === 'basemap' ? '關閉底圖選單' : '關閉圖層選單'"
          @click="open = ''"
        >
          <AtlasIcon name="close" />
        </button>
      </div>
      <div v-if="open === 'basemap'">
        <fieldset class="basemap-options">
          <legend>底圖</legend>
          <p class="layer-help">選擇一種背景地圖</p>
          <div class="basemap-grid">
            <label
              ><input
                type="radio"
                name="atlas-basemap"
                :checked="modelValue === 'basic'"
                @change="emit('update:modelValue', 'basic')"
              /><span>基本地圖</span></label
            ><label
              ><input
                type="radio"
                name="atlas-basemap"
                :checked="modelValue === 'satellite'"
                @change="emit('update:modelValue', 'satellite')"
              /><span>衛星影像</span></label
            >
          </div>
        </fieldset>
        <fieldset class="map-view-options basemap-options">
          <legend>地圖視角</legend>
          <div class="basemap-grid">
            <label
              ><input
                type="radio"
                name="atlas-view"
                :checked="terrainMode === '2d'"
                @change="emit('update:terrainMode', '2d')"
              /><span>2D平面</span></label
            >
            <label
              ><input
                type="radio"
                name="atlas-view"
                :checked="terrainMode === '3d'"
                @change="emit('update:terrainMode', '3d')"
              /><span>3D地形</span></label
            >
          </div>
        </fieldset>
      </div>
      <div
        v-else-if="open === 'layers'"
        class="data-layer-options"
        role="group"
        aria-label="資料圖層"
      >
        <p class="data-layer-heading">資料圖層</p>
        <div
          ref="tabList"
          class="layer-tabs"
          role="tablist"
          aria-label="資料圖層分類"
        >
          <button
            v-for="(tab, index) in layerTabs"
            :key="tab.id"
            type="button"
            role="tab"
            :id="`${tabId}-tab-${tab.id}`"
            :aria-controls="`${tabId}-panel-${tab.id}`"
            :aria-selected="layerTab === tab.id"
            :tabindex="layerTab === tab.id ? 0 : -1"
            @click="layerTab = tab.id"
            @keydown="tabKeydown($event, index)"
          >
            {{ tab.name }}
          </button>
        </div>
        <div class="layer-tab-content">
          <section
            v-if="annotations"
            v-show="layerTab === 'annotations'"
            role="tabpanel"
            :id="`${tabId}-panel-annotations`"
            :aria-labelledby="`${tabId}-tab-annotations`"
            class="layer-tab-panel"
          >
            <table class="annotation-visibility-list" aria-label="標註顯示清單">
              <colgroup>
                <col class="visibility-column" />
                <col />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">顯示</th>
                  <th scope="col">名稱</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    <label class="feature-visibility-toggle"
                      ><input
                        type="checkbox"
                        :id="`${tabId}-annotations`"
                        aria-label="顯示標註圖層"
                        :checked="showAnnotations"
                        @change="
                          emit('update:showAnnotations', $event.target.checked)
                        "
                      /><span class="sr-only">地圖標註</span></label
                    >
                  </td>
                  <td>
                    <label :for="`${tabId}-annotations`"
                      >地圖標註 · {{ count }} 筆</label
                    >
                  </td>
                </tr>
                <tr>
                  <td>
                    <label class="feature-visibility-toggle"
                      ><input
                        type="checkbox"
                        :id="`${tabId}-follow`"
                        aria-label="地圖跟隨標註"
                        :checked="followAnnotations"
                        @change="
                          emit(
                            'update:followAnnotations',
                            $event.target.checked,
                          )
                        "
                      /><span class="sr-only">跟隨選中紀錄的標註</span></label
                    >
                  </td>
                  <td>
                    <label :for="`${tabId}-follow`">跟隨選中紀錄的標註</label>
                  </td>
                </tr>
                <tr v-for="feature in features" :key="feature.id">
                  <td>
                    <label class="feature-visibility-toggle"
                      ><input
                        type="checkbox"
                        :id="`${tabId}-feature-${feature.id}`"
                        :aria-label="`顯示標註：${feature.name}`"
                        :checked="featureVisible(feature.id)"
                        @change="
                          emit('toggle-feature', {
                            id: feature.id,
                            visible: $event.target.checked,
                          })
                        "
                      /><span class="sr-only">{{ feature.name }}</span></label
                    >
                  </td>
                  <td>
                    <label :for="`${tabId}-feature-${feature.id}`">{{
                      feature.name
                    }}</label>
                  </td>
                </tr>
              </tbody>
            </table>
            <p v-if="!features.length" class="layer-help">
              {{
                canAnnotate
                  ? "尚無標註，可使用「建立標註」新增。"
                  : "尚無標註。"
              }}
            </p>
          </section>
          <section
            v-show="layerTab === 'geology'"
            role="tabpanel"
            :id="`${tabId}-panel-geology`"
            :aria-labelledby="`${tabId}-tab-geology`"
            class="layer-tab-panel"
          >
            <p v-if="terrainMode === '3d'" class="layer-source-note">
              地質與等高線請切回2D檢視
            </p>
            <table
              class="annotation-visibility-list external-layer-table"
              aria-label="地質資料圖層"
            >
              <colgroup>
                <col class="visibility-column" />
                <col />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">顯示</th>
                  <th scope="col">名稱</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="layer in externalLayers" :key="layer.id">
                  <td>
                    <label class="feature-visibility-toggle"
                      ><input
                        type="checkbox"
                        :id="`${tabId}-external-${layer.id}`"
                        :aria-label="`顯示${layer.name}圖層`"
                        :disabled="terrainMode === '3d'"
                        :checked="layer.enabled"
                        @change="
                          emit(
                            'toggle-external',
                            layer.id,
                            $event.target.checked,
                          )
                        "
                      />
                      <span class="sr-only">{{ layer.name }}</span></label
                    >
                  </td>
                  <td>
                    <label :for="`${tabId}-external-${layer.id}`">{{
                      layer.name
                    }}</label>
                  </td>
                </tr>
              </tbody>
            </table>
            <h3 class="layer-source-heading">官方圖資來源</h3>
            <div
              v-for="layer in externalLayers"
              :key="layer.id"
              class="external-layer-row"
              :data-layer-id="layer.id"
            >
              <h4>{{ layer.name }}</h4>
              <p class="layer-scale">{{ layer.scale }}</p>
              <a
                class="external-layer-source"
                :aria-label="`${layer.name}來源`"
                :href="layer.sourceUrl"
                target="_blank"
                rel="noopener noreferrer"
                >{{ layer.sourceLabel }}</a
              >
              <p v-if="layer.description" class="layer-source-note">
                {{ layer.description }}
              </p>
              <template v-if="layer.enabled && terrainMode !== '3d'">
                <p v-if="layer.loading" class="layer-loading" role="status">
                  正在載入{{ layer.name }}…
                </p>
                <p
                  v-if="layer.data?.loaded"
                  class="layer-source-note"
                  role="status"
                >
                  {{
                    layer.data.count
                      ? `目前視窗 ${layer.data.count} 筆劈理（葉理）位態`
                      : "目前視窗沒有官方劈理（葉理）位態資料"
                  }}
                </p>
                <div v-if="layer.error" class="layer-error">
                  <p role="alert">{{ layer.error }}</p>
                  <button
                    :aria-label="`重新載入${layer.name}`"
                    @click="emit('retry-external', layer.id)"
                  >
                    重新載入
                  </button>
                </div>
                <GeologyLegend v-if="layer.legend" :state="layer.legend" />
                <a
                  v-if="layer.legendUrl"
                  class="external-layer-source"
                  :href="layer.legendUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  >查看圖例</a
                >
              </template>
            </div>
          </section>
        </div>
      </div>
    </div>
  </section>
</template>

<style src="../styles/components/map-layers.css" scoped></style>

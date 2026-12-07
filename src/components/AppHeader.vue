<script setup>
import { useWorkspace } from "../composables/workspaceContext";
import AtlasIcon from "./AtlasIcon.vue";
import { useTheme } from "../composables/useTheme";
const { preference } = useTheme();
const { loading, error, synced, refresh } = useWorkspace();
</script>
<template>
  <header class="topbar flex items-center justify-between gap-6 px-6">
    <a class="brand flex items-center gap-3" href="#/"
      ><span class="brand-mark"><AtlasIcon name="map" /></span
      ><span class="brand-name">GeoPORT 調查報告記事</span></a
    >
    <div class="header-actions">
      <label class="theme-control"
        ><span>外觀</span
        ><select aria-label="外觀" v-model="preference">
          <option value="system">跟隨系統</option>
          <option value="light">淺色</option>
          <option value="dark">深色</option>
        </select></label
      >
      <div class="sync flex items-center gap-3">
        <span class="sync-label">{{
          loading ? "同步中…" : error ? "同步中斷" : `已同步 ${synced}`
        }}</span
        ><button
          class="icon-button"
          aria-label="重新同步"
          :disabled="loading"
          @click="refresh"
        >
          <AtlasIcon name="refresh" />
        </button>
      </div>
    </div>
  </header>
</template>

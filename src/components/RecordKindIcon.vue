<script setup>
import { computed } from "vue";
import { recordVisual } from "../lib/timeline.js";
import "../styles/components/record-kind-icon.css";
const props = defineProps({ kind: { type: String, required: true } });
const visual = computed(() => recordVisual({ record_kind: props.kind }));
</script>
<template>
  <svg
    class="record-kind-icon"
    viewBox="0 0 32 32"
    aria-hidden="true"
    focusable="false"
    :data-record-kind="visual.kind"
    :data-shape="visual.shape"
  >
    <circle
      v-if="visual.shape === 'circle'"
      cx="16"
      cy="16"
      r="11"
      :fill="visual.color"
      stroke="white"
      stroke-width="2"
    />
    <rect
      v-else-if="visual.shape === 'square'"
      x="5"
      y="5"
      width="22"
      height="22"
      rx="3"
      :fill="visual.color"
      stroke="white"
      stroke-width="2"
    />
    <polygon
      v-else-if="visual.shape === 'diamond'"
      points="16,3 29,16 16,29 3,16"
      :fill="visual.color"
      stroke="white"
      stroke-width="2"
    />
    <polygon
      v-else
      points="16,3 29,27 3,27"
      :fill="visual.color"
      stroke="white"
      stroke-width="2"
    />
  </svg>
</template>

<script setup>
const props = defineProps({ modelValue: Object, geometryType: String });
const emit = defineEmits(["update:modelValue"]);
function update(key, value) {
  emit("update:modelValue", { ...props.modelValue, [key]: value });
}
</script>

<template>
  <fieldset class="annotation-style-editor">
    <legend>標註樣式</legend>
    <div class="annotation-style-fields">
      <label
        >外框顏色<input
          type="color"
          :value="modelValue.color"
          @input="update('color', $event.target.value)"
      /></label>
      <label v-if="geometryType !== 'LineString'"
        >填色顏色<input
          type="color"
          :value="modelValue.fillColor"
          @input="update('fillColor', $event.target.value)"
      /></label>
      <label
        >線寬<input
          type="number"
          min="1"
          max="10"
          step="1"
          required
          :value="modelValue.weight"
          @input="update('weight', $event.target.valueAsNumber)"
      /></label>
      <label
        >線條樣式<select
          aria-label="線條樣式"
          :value="modelValue.lineStyle"
          @change="update('lineStyle', $event.target.value)"
        >
          <option value="solid">實線</option>
          <option value="dash">虛線</option>
          <option value="dot">點線</option>
        </select></label
      >
      <label
        >外框透明度<input
          type="number"
          min="0"
          max="1"
          step="0.01"
          required
          :value="modelValue.opacity"
          @input="update('opacity', $event.target.valueAsNumber)"
      /></label>
      <label v-if="geometryType !== 'LineString'"
        >填色透明度<input
          type="number"
          min="0"
          max="1"
          step="0.01"
          required
          :value="modelValue.fillOpacity"
          @input="update('fillOpacity', $event.target.valueAsNumber)"
      /></label>
      <template v-if="geometryType === 'Point'">
        <label
          >點形狀<select
            aria-label="點形狀"
            :value="modelValue.pointShape"
            @change="update('pointShape', $event.target.value)"
          >
            <option value="square">方形</option>
            <option value="circle">圓形</option>
            <option value="triangle">三角形</option>
          </select></label
        >
        <label
          >點大小<input
            type="number"
            min="8"
            max="32"
            step="1"
            required
            :value="modelValue.pointSize"
            @input="update('pointSize', $event.target.valueAsNumber)"
        /></label>
      </template>
    </div>
    <p class="hint">
      透明度 0 為全透明，1 為不透明；大小與線寬以螢幕像素計算。
    </p>
  </fieldset>
</template>

<style src="../styles/components/annotation-style-editor.css" scoped></style>

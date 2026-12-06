<script setup>
defineProps({ state: { type: Object, required: true } });
</script>
<template>
  <section class="geology-legend" aria-label="目前視窗地層圖例">
    <h3>目前視窗地層圖例 · {{ state.scale }}</h3>
    <p class="layer-help">
      依官方五萬分之一圖資更新；色塊與地層名稱均取自官方來源。
    </p>
    <p v-if="state.loading" role="status">正在取得地層圖例…</p>
    <p v-else-if="state.error" role="alert">{{ state.error }}</p>
    <p v-else-if="state.loaded && !state.items.length">
      目前視窗沒有官方五萬分之一地層圖例
    </p>
    <ul v-if="state.items.length">
      <li v-for="item in state.items" :key="JSON.stringify([item.name, item.code, item.age])">
        <img
          :src="item.imageUrl"
          alt=""
          loading="lazy"
          referrerpolicy="no-referrer"
        />
        <span
          >{{ item.name }}（{{ item.code }}）<small>{{ item.age }}</small></span
        >
      </li>
    </ul>
    <button
      type="button"
      :disabled="state.loading"
      aria-label="重新取得地層圖例"
      @click="state.retry()"
    >
      重新取得圖例
    </button>
  </section>
</template>

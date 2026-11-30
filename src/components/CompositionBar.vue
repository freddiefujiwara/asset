<script setup>
import { computed } from "vue";
import { formatYen } from "@/domain/format";

/**
 * 支出の構成を1本の積み上げバーで見せる（色と幅で掴む）。
 * segments: [{ label, value, color }]
 */
const props = defineProps({
  segments: { type: Array, default: () => [] },
});

const total = computed(() =>
  props.segments.reduce((sum, segment) => sum + Math.max(0, segment.value), 0),
);
const parts = computed(() =>
  props.segments
    .filter((segment) => segment.value > 0)
    .map((segment) => ({
      ...segment,
      pct: total.value ? (segment.value / total.value) * 100 : 0,
    })),
);
</script>

<template>
  <div class="composition">
    <div class="composition-bar">
      <div
        v-for="part in parts"
        :key="part.label"
        class="composition-segment"
        :style="{ width: `${part.pct}%`, background: part.color }"
        :title="`${part.label} ${formatYen(part.value)}`"
      ></div>
    </div>
    <ul class="composition-legend">
      <li v-for="part in parts" :key="part.label">
        <span class="composition-dot" :style="{ background: part.color }"></span>
        {{ part.label }}
        <span class="amount-value">{{ formatYen(part.value) }}</span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.composition-bar {
  display: flex;
  height: 28px;
  border-radius: 8px;
  overflow: hidden;
  background: var(--surface-muted, #2a2f3a);
}
.composition-segment {
  height: 100%;
  min-width: 2px;
}
.composition-legend {
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  gap: 4px 18px;
  margin: 8px 0 0;
  padding: 0;
  font-size: 0.9rem;
}
.composition-dot {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 3px;
  margin-right: 6px;
}
</style>

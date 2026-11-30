<script setup>
import { computed } from "vue";

/**
 * 月を帯で選ぶ。柱の高さはその月の支出、破線は「いつも」の支出。
 * months: [{ month, expense }]
 */
const props = defineProps({
  months: { type: Array, default: () => [] },
  selected: { type: String, default: "" },
  average: { type: Number, default: 0 },
});
const emit = defineEmits(["select"]);

const BAR_AREA_PX = 44;
const max = computed(() => Math.max(0, ...props.months.map((row) => row.expense)));
const heightPct = (row) => (max.value ? Math.max(4, (row.expense / max.value) * 100) : 4);
const averageLineBottom = computed(
  () => `calc(1.5em + ${max.value ? (props.average / max.value) * BAR_AREA_PX : 0}px)`,
);
const monthLabel = (month) => {
  const [year, m] = month.split("-");
  return Number(m) === 1 || month === props.months[0]?.month
    ? `${year}/${Number(m)}月`
    : `${Number(m)}月`;
};
</script>

<template>
  <div class="month-strip">
    <div class="month-cells">
      <button
        v-for="row in months"
        :key="row.month"
        type="button"
        class="month-cell"
        :class="{ 'is-selected': row.month === selected }"
        @click="emit('select', row.month)"
      >
        <span class="month-bar-area">
          <span class="month-bar" :style="{ height: `${heightPct(row)}%` }"></span>
        </span>
        <span class="month-name">{{ monthLabel(row.month) }}</span>
      </button>
      <span class="month-average-line" :style="{ bottom: averageLineBottom }"></span>
    </div>
    <p class="month-note">破線＝いつもの支出（月平均）</p>
  </div>
</template>

<style scoped>
.month-cells {
  position: relative;
  display: flex;
  gap: 4px;
}
.month-cell {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 4px 0 2px;
  border: 2px solid transparent;
  border-radius: 8px;
  background: none;
  color: var(--muted);
  font: inherit;
  cursor: pointer;
}
.month-cell.is-selected {
  border-color: var(--accent, #3b82f6);
  background: var(--surface-elevated);
  color: var(--text);
}
.month-bar-area {
  display: flex;
  align-items: flex-end;
  height: 44px;
  width: 100%;
  max-width: 34px;
}
.month-bar {
  display: block;
  width: 100%;
  border-radius: 4px 4px 0 0;
  background: #f59e0b;
}
.month-cell.is-selected .month-bar {
  background: #3b82f6;
}
.month-name {
  font-size: 0.72rem;
  line-height: 1.5em;
  white-space: nowrap;
}
.month-average-line {
  position: absolute;
  left: 0;
  right: 0;
  border-top: 2px dashed #ec4899;
  pointer-events: none;
}
.month-note {
  margin: 6px 0 0;
  font-size: 0.8rem;
  color: var(--muted);
}
</style>

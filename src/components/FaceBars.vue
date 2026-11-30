<script setup>
import { computed } from "vue";
import { formatYen } from "@/domain/format";

/**
 * 顔ぶれを「いつもとの差」と同じカード型のバーで見せる。
 * 行のクリックで明細へ掘る。
 * faces: [{ label, large, small, monthlyAvgYen, activeMonths }]
 */
const props = defineProps({
  faces: { type: Array, default: () => [] },
  monthsCount: { type: Number, default: 0 },
  color: { type: String, default: "#38bdf8" },
});
const emit = defineEmits(["select"]);

const max = computed(() => Math.max(0, ...props.faces.map((face) => face.monthlyAvgYen)));
const widthPct = (face) => (max.value ? (face.monthlyAvgYen / max.value) * 100 : 0);
</script>

<template>
  <div class="face-bars">
    <button
      v-for="face in faces"
      :key="face.label"
      type="button"
      class="face-row"
      @click="emit('select', face)"
    >
      <span class="face-head">
        <span class="face-label">{{ face.label }}</span>
        <span class="face-months">{{ monthsCount }}か月中{{ face.activeMonths }}か月</span>
      </span>
      <span class="face-track">
        <span class="face-fill" :style="{ width: `${widthPct(face)}%`, background: color }"></span>
      </span>
      <span class="face-amount amount-value">{{ formatYen(face.monthlyAvgYen) }}</span>
    </button>
  </div>
</template>

<style scoped>
.face-bars {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.face-row {
  display: grid;
  grid-template-columns: minmax(9em, 13em) 1fr minmax(5.5em, auto);
  align-items: center;
  gap: 6px 12px;
  width: 100%;
  padding: 6px 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface-elevated);
  color: var(--text);
  font: inherit;
  cursor: pointer;
  text-align: left;
}
.face-head {
  display: flex;
  flex-direction: column;
}
.face-label {
  font-weight: 600;
  font-size: 0.92rem;
}
.face-months {
  font-size: 0.75rem;
  color: var(--muted);
}
.face-track {
  position: relative;
  display: block;
  height: 18px;
  border-radius: 5px;
  background: var(--surface-muted, #2a2f3a);
  overflow: hidden;
}
.face-fill {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  border-radius: 5px;
}
.face-amount {
  font-weight: 700;
  text-align: right;
  white-space: nowrap;
}
@media (max-width: 700px) {
  .face-row {
    grid-template-columns: 1fr auto;
  }
  .face-track {
    grid-column: 1 / -1;
    order: 3;
  }
}
</style>

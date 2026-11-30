<script setup>
import { computed } from "vue";
import { formatYen } from "@/domain/format";

/**
 * 「いつもとの差」を中央軸から左右に伸びるバーで見せる。
 * 右（赤）＝いつもより多い、左（緑）＝いつもより少ない。
 * 行のクリックでそのカテゴリの明細へ掘る。
 * categories: [{ label, monthYen, averageYen, diffYen }]
 */
const props = defineProps({
  categories: { type: Array, default: () => [] },
});
const emit = defineEmits(["select"]);

const rows = computed(() => props.categories.filter((category) => category.diffYen !== 0));
const max = computed(() => Math.max(0, ...rows.value.map((category) => Math.abs(category.diffYen))));

const fillStyle = (category) => {
  const pct = max.value ? (Math.abs(category.diffYen) / max.value) * 50 : 0;
  return category.diffYen > 0
    ? { left: "50%", width: `${pct}%`, background: "#ef4444" }
    : { right: "50%", width: `${pct}%`, background: "#22c55e" };
};
const signedYen = (yen) => `${yen > 0 ? "+" : ""}${formatYen(yen)}`;
</script>

<template>
  <div class="deviation">
    <div class="deviation-bars">
      <button
        v-for="category in rows"
        :key="category.label"
        type="button"
        class="deviation-row"
        @click="emit('select', category)"
      >
        <span class="deviation-label">{{ category.label }}</span>
        <span class="deviation-track">
          <span class="deviation-axis"></span>
          <span class="deviation-fill" :style="fillStyle(category)"></span>
        </span>
        <span class="deviation-amount amount-value">{{ signedYen(category.diffYen) }}</span>
      </button>
    </div>
    <p class="deviation-note">
      右（赤）＝いつもより多い／左（緑）＝いつもより少ない。バーは差額の大きさです
    </p>
  </div>
</template>

<style scoped>
.deviation-bars {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.deviation-row {
  display: grid;
  grid-template-columns: minmax(7em, 11em) 1fr minmax(6em, auto);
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
.deviation-label {
  font-weight: 600;
  font-size: 0.92rem;
}
.deviation-track {
  position: relative;
  display: block;
  height: 18px;
  border-radius: 5px;
  background: var(--surface-muted, #2a2f3a);
  overflow: hidden;
}
.deviation-axis {
  position: absolute;
  left: 50%;
  top: 0;
  bottom: 0;
  width: 2px;
  margin-left: -1px;
  background: var(--muted);
  opacity: 0.7;
}
.deviation-fill {
  position: absolute;
  top: 0;
  bottom: 0;
}
.deviation-amount {
  font-weight: 700;
  text-align: right;
  white-space: nowrap;
}
.deviation-note {
  margin: 8px 0 0;
  font-size: 0.8rem;
  color: var(--muted);
}
@media (max-width: 700px) {
  .deviation-row {
    grid-template-columns: 1fr auto;
  }
  .deviation-track {
    grid-column: 1 / -1;
    order: 3;
  }
}
</style>

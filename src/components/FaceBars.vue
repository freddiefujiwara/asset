<script setup>
import { computed } from "vue";
import { formatSignedYen, formatYen } from "@/domain/format";

/**
 * 選んだ月の顔ぶれをカード型のバーで見せる。
 * 棒はその月の実額、棒の中の縦線は「いつも」（月平均）の位置。
 * 行のクリックで明細へ掘る。
 * faces: [{ label, large, small, monthYen, averageYen, diffYen }]
 * invert: 収入用。true のとき「いつもより多い」を良い方向として色付ける。
 */
const props = defineProps({
  faces: { type: Array, default: () => [] },
  color: { type: String, default: "#38bdf8" },
  invert: { type: Boolean, default: false },
});
const emit = defineEmits(["select"]);

const max = computed(() =>
  Math.max(0, ...props.faces.map((face) => Math.max(face.monthYen, face.averageYen))),
);
const widthPct = (value) => (max.value ? (value / max.value) * 100 : 0);
const deltaClass = (face) => {
  if (face.diffYen === 0) return "is-same";
  return (face.diffYen > 0) === props.invert ? "is-good" : "is-bad";
};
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
        <span class="face-usual">いつも {{ formatYen(face.averageYen) }}</span>
      </span>
      <span class="face-track">
        <span class="face-fill" :style="{ width: `${widthPct(face.monthYen)}%`, background: color }"></span>
        <span
          v-if="face.averageYen > 0"
          class="face-tick"
          :style="{ left: `${widthPct(face.averageYen)}%` }"
        ></span>
      </span>
      <span class="face-side">
        <span class="face-amount amount-value">{{ formatYen(face.monthYen) }}</span>
        <span class="face-delta" :class="deltaClass(face)">{{ formatSignedYen(face.diffYen) }}</span>
      </span>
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
.face-usual {
  font-size: 0.75rem;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.face-track {
  position: relative;
  display: block;
  height: 18px;
  border-radius: 5px;
  background: var(--surface-muted, #2a2f3a);
}
.face-fill {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  border-radius: 5px;
}
.face-tick {
  position: absolute;
  top: -2px;
  bottom: -2px;
  width: 2px;
  background: var(--text);
  opacity: 0.75;
}
.face-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
}
.face-amount {
  font-weight: 700;
  text-align: right;
  white-space: nowrap;
}
.face-delta {
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.face-delta.is-good {
  color: #22c55e;
}
.face-delta.is-bad {
  color: #ef4444;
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

<script setup>
import { computed, ref } from "vue";
import { formatYen } from "@/domain/format";

/**
 * 年間のリズムを12本の柱で見せる。柱の高さは、その月の一番大きな
 * 支出（年払い・定期券などの単発の大物が飛び出る）。クリックで
 * その月を選ぶ（下の「いつもとの差」がその月に切り替わる）。
 * rhythm: [{ month, items: [{ name, amountYen, category, date }] }]
 */
const props = defineProps({
  rhythm: { type: Array, default: () => [] },
});
const emit = defineEmits(["select", "jump"]);

const columns = computed(() =>
  props.rhythm.map((row) => ({
    month: row.month,
    top: row.items[0] ?? null,
    value: row.items[0]?.amountYen ?? 0,
  })),
);
const max = computed(() => Math.max(0, ...columns.value.map((column) => column.value)));
const heightPct = (column) => (max.value ? Math.max(4, (column.value / max.value) * 100) : 4);

const selectedMonth = ref("");
const focused = computed(() => {
  const chosen = columns.value.find((column) => column.month === selectedMonth.value);
  if (chosen) return chosen;
  return columns.value.reduce(
    (best, column) => (best === null || column.value > best.value ? column : best),
    null,
  );
});

const monthLabel = (month) => {
  const [year, m] = month.split("-");
  return Number(m) === 1 || month === props.rhythm[0]?.month
    ? `${year}/${Number(m)}月`
    : `${Number(m)}月`;
};

const pick = (column) => {
  selectedMonth.value = column.month;
  emit("select", column.month);
};
</script>

<template>
  <div class="rhythm">
    <div class="rhythm-strip">
      <button
        v-for="column in columns"
        :key="column.month"
        type="button"
        class="rhythm-column"
        :class="{ 'is-focused': focused?.month === column.month }"
        @click="pick(column)"
      >
        <span class="rhythm-bar-area">
          <span class="rhythm-bar" :style="{ height: `${heightPct(column)}%` }"></span>
        </span>
        <span class="rhythm-month">{{ monthLabel(column.month) }}</span>
      </button>
    </div>
    <p v-if="focused?.top" class="rhythm-caption">
      {{ monthLabel(focused.month) }}の一番大きな支出:
      {{ focused.top.name }}
      <span class="amount-value">{{ formatYen(focused.top.amountYen) }}</span>
      <button type="button" class="rhythm-jump" @click="emit('jump', focused.month)">
        この月の明細を見る
      </button>
    </p>
    <p v-else class="rhythm-caption">大きな支出はありません</p>
  </div>
</template>

<style scoped>
.rhythm-strip {
  display: flex;
  gap: 4px;
  align-items: stretch;
}
.rhythm-column {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 4px 0 2px;
  border: none;
  border-radius: 8px;
  background: none;
  color: var(--muted);
  font: inherit;
  cursor: pointer;
}
.rhythm-column.is-focused {
  background: var(--surface-elevated);
  color: var(--text);
}
.rhythm-bar-area {
  display: flex;
  align-items: flex-end;
  height: 72px;
  width: 100%;
  max-width: 34px;
}
.rhythm-bar {
  display: block;
  width: 100%;
  border-radius: 4px 4px 0 0;
  background: #a855f7;
}
.rhythm-month {
  font-size: 0.72rem;
  white-space: nowrap;
}
.rhythm-caption {
  margin: 8px 0 0;
  font-size: 0.9rem;
}
.rhythm-jump {
  margin-left: 10px;
  border: none;
  background: none;
  color: var(--accent, #3b82f6);
  font: inherit;
  font-size: 0.88rem;
  cursor: pointer;
  padding: 0;
  text-decoration: underline;
}
</style>

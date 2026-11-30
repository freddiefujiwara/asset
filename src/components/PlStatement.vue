<script setup>
import { computed } from "vue";
import { formatYen } from "@/domain/format";

// 「いつも」の姿を損益計算書（P/L）の形で見せる部品。
// バーの長さと割合はすべて収入を100%として表す。
const props = defineProps({
  averages: { type: Object, required: true },
});

const pct = (value) =>
  props.averages.income > 0 ? (value / props.averages.income) * 100 : 0;
const formatPct = (value) => `${pct(value).toFixed(1)}%`;
const barWidth = (value) => `${Math.min(100, Math.max(0, pct(value)))}%`;

const expenseRows = computed(() => [
  { label: "固定費", value: props.averages.fixed, color: "#38bdf8" },
  { label: "変動費", value: props.averages.variable, color: "#f59e0b" },
  { label: "特別な支出", value: props.averages.special, color: "#a855f7" },
]);
</script>

<template>
  <div class="pl">
    <div class="pl-row">
      <span class="pl-label">収入</span>
      <span class="pl-bar">
        <span class="pl-fill" :style="{ width: '100%', background: '#22c55e' }" />
      </span>
      <span class="pl-amount amount-value">{{ formatYen(averages.income) }}</span>
      <span class="pl-pct">100%</span>
    </div>

    <p class="pl-section">支出</p>
    <div v-for="row in expenseRows" :key="row.label" class="pl-row pl-indent">
      <span class="pl-label">{{ row.label }}</span>
      <span class="pl-bar">
        <span class="pl-fill" :style="{ width: barWidth(row.value), background: row.color }" />
      </span>
      <span class="pl-amount amount-value">{{ formatYen(row.value) }}</span>
      <span class="pl-pct">{{ formatPct(row.value) }}</span>
    </div>
    <div class="pl-row pl-subtotal">
      <span class="pl-label">支出合計</span>
      <span class="pl-bar">
        <span class="pl-fill" :style="{ width: barWidth(averages.expense), background: '#94a3b8' }" />
      </span>
      <span class="pl-amount amount-value">{{ formatYen(averages.expense) }}</span>
      <span class="pl-pct">{{ formatPct(averages.expense) }}</span>
    </div>

    <div class="pl-row pl-net">
      <span class="pl-label">純収支</span>
      <span class="pl-bar">
        <span
          class="pl-fill"
          :style="{
            width: barWidth(averages.net),
            background: averages.net >= 0 ? '#22c55e' : '#ef4444',
          }"
        />
      </span>
      <span class="pl-amount amount-value">{{ formatYen(averages.net) }}</span>
      <span class="pl-pct">{{ formatPct(averages.net) }}</span>
    </div>
    <p class="pl-note">割合は収入を100%とした構成比です。純収支の割合が純収支率です。</p>
  </div>
</template>

<style scoped>
.pl {
  display: grid;
  gap: 6px;
}
.pl-row {
  display: grid;
  grid-template-columns: 6.5em 1fr 7em 3.6em;
  align-items: center;
  gap: 10px;
}
.pl-label {
  font-size: 0.92rem;
  white-space: nowrap;
}
.pl-indent .pl-label {
  padding-left: 1em;
  color: var(--text-muted, inherit);
}
.pl-bar {
  display: block;
  height: 14px;
  border-radius: 4px;
  background: var(--surface-muted, rgba(128, 128, 128, 0.15));
  overflow: hidden;
}
.pl-fill {
  display: block;
  height: 100%;
  border-radius: 4px;
}
.pl-amount {
  text-align: right;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.pl-pct {
  text-align: right;
  font-size: 0.85rem;
  color: var(--text-muted, inherit);
  font-variant-numeric: tabular-nums;
}
.pl-section {
  margin: 8px 0 0;
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--text-muted, inherit);
}
.pl-subtotal {
  border-top: 1px solid var(--border, rgba(128, 128, 128, 0.4));
  padding-top: 8px;
  font-weight: 600;
}
.pl-net {
  border-top: 3px double var(--text, currentColor);
  padding-top: 10px;
  font-weight: 700;
  font-size: 1.05rem;
}
.pl-note {
  margin: 4px 0 0;
  font-size: 0.8rem;
  color: var(--text-muted, inherit);
}
</style>

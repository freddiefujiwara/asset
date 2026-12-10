<script setup>
import { computed, ref, watch } from "vue";
import { formatSignedYen, formatYen } from "@/domain/format";

// 選んだ月の収支を損益計算書（P/L）の形で見せる部品。
// 棒はその月の実額（収入を100%として表す）、棒の中の縦線は「いつも」の位置。
// 各行の下に「いつも」の額と差を出す。
// 4区分（収入・固定費・変動費・特別な支出）の行はタップで開き、
// その月のカテゴリ別内訳（details）をアコーディオンで見せる。
// 内訳のカテゴリを押すと select（区分とラベル）を emit し、明細への遷移は親に任せる。
// 開閉状態は expandedKey で親と同期できる（v-model:expanded-key）。
// 渡されない場合はこの部品の中で閉じた状態から始める。
const props = defineProps({
  totals: { type: Object, required: true },
  averages: { type: Object, required: true },
  details: { type: Object, default: () => ({}) },
  expandedKey: { type: String, default: undefined },
});

const emit = defineEmits(["select", "update:expandedKey"]);

const internalExpandedKey = ref(props.expandedKey ?? null);
watch(
  () => props.expandedKey,
  (value) => {
    if (value !== undefined) {
      internalExpandedKey.value = value || null;
    }
  },
);
const expandedKey = computed(() => internalExpandedKey.value);
const isExpandable = (row) => Array.isArray(props.details[row.key]);
const toggle = (row) => {
  const next = expandedKey.value === row.key ? null : row.key;
  internalExpandedKey.value = next;
  emit("update:expandedKey", next ?? "");
};
const catMax = (row) =>
  Math.max(0, ...(props.details[row.key] ?? []).map((cat) => Math.max(cat.monthYen, cat.averageYen)));
const catWidth = (row, cat) => `${catMax(row) ? (cat.monthYen / catMax(row)) * 100 : 0}%`;
const catTickLeft = (row, cat) =>
  catMax(row) && cat.averageYen > 0 ? `${(cat.averageYen / catMax(row)) * 100}%` : null;

const pct = (value) =>
  props.totals.income > 0 ? (value / props.totals.income) * 100 : 0;
const formatPct = (value) => `${pct(value).toFixed(1)}%`;
const barWidth = (value) => `${Math.min(100, Math.max(0, pct(value)))}%`;
const tickLeft = (average) =>
  props.totals.income > 0 && average > 0
    ? `${Math.min(100, Math.max(0, pct(average)))}%`
    : null;

const rows = computed(() => [
  { key: "income", label: "収入", value: props.totals.income, average: props.averages.income, color: "#22c55e", goodWhenUp: true, kind: "income" },
  { key: "fixed", label: "固定費", value: props.totals.fixed, average: props.averages.fixed, color: "#38bdf8", goodWhenUp: false, kind: "expense" },
  { key: "variable", label: "変動費", value: props.totals.variable, average: props.averages.variable, color: "#f59e0b", goodWhenUp: false, kind: "expense" },
  { key: "special", label: "特別な支出", value: props.totals.special, average: props.averages.special, color: "#a855f7", goodWhenUp: false, kind: "expense" },
  { key: "expense", label: "支出合計", value: props.totals.expense, average: props.averages.expense, color: "#94a3b8", goodWhenUp: false, kind: "subtotal" },
  { key: "net", label: "純収支", value: props.totals.net, average: props.averages.net, color: props.totals.net >= 0 ? "#22c55e" : "#ef4444", goodWhenUp: true, kind: "net" },
]);
const deltaClass = (row) => {
  const diff = row.value - row.average;
  if (diff === 0) return "is-same";
  return (diff > 0) === row.goodWhenUp ? "is-good" : "is-bad";
};
</script>

<template>
  <div class="pl">
    <template v-for="row in rows" :key="row.key">
      <p v-if="row.key === 'fixed'" class="pl-section">支出</p>
      <div
        class="pl-row"
        :class="{ 'pl-indent': row.kind === 'expense', 'pl-subtotal': row.kind === 'subtotal', 'pl-net': row.kind === 'net', 'pl-clickable': isExpandable(row) }"
        :role="isExpandable(row) ? 'button' : undefined"
        :aria-expanded="isExpandable(row) ? expandedKey === row.key : undefined"
        @click="isExpandable(row) && toggle(row)"
      >
        <span class="pl-label">{{ row.label }}<span v-if="isExpandable(row)" class="pl-chevron">{{ expandedKey === row.key ? "▾" : "▸" }}</span></span>
        <span class="pl-bar">
          <span class="pl-fill" :style="{ width: barWidth(row.value), background: row.color }" />
          <span v-if="tickLeft(row.average) !== null" class="pl-tick" :style="{ left: tickLeft(row.average) }" />
        </span>
        <span class="pl-amount amount-value">{{ formatYen(row.value) }}</span>
        <span class="pl-pct">{{ formatPct(row.value) }}</span>
      </div>
      <p class="pl-delta">
        <span class="pl-usual amount-value">いつも {{ formatYen(row.average) }}</span>
        <span class="pl-diff amount-value" :class="deltaClass(row)">{{ formatSignedYen(row.value - row.average) }}</span>
      </p>
      <div v-if="isExpandable(row) && expandedKey === row.key" class="pl-detail">
        <div v-for="cat in details[row.key]" :key="cat.label" class="pl-cat" @click="emit('select', { section: row.key, label: cat.label })">
          <div class="pl-row pl-cat-row">
            <span class="pl-label pl-cat-label">{{ cat.label }}</span>
            <span class="pl-bar">
              <span class="pl-fill" :style="{ width: catWidth(row, cat), background: row.color }" />
              <span v-if="catTickLeft(row, cat) !== null" class="pl-tick" :style="{ left: catTickLeft(row, cat) }" />
            </span>
            <span class="pl-amount amount-value">{{ formatYen(cat.monthYen) }}</span>
            <span />
          </div>
          <p class="pl-delta pl-cat-delta">
            <span class="pl-usual amount-value">いつも {{ formatYen(cat.averageYen) }}</span>
            <span class="pl-diff amount-value" :class="deltaClass({ value: cat.monthYen, average: cat.averageYen, goodWhenUp: row.goodWhenUp })">{{ formatSignedYen(cat.diffYen) }}</span>
          </p>
        </div>
        <p v-if="!details[row.key].length" class="pl-cat-empty">この月の内訳はありません。</p>
      </div>
    </template>
    <p class="pl-note">棒はその月の実額、棒の中の縦線はいつもの位置です。割合は収入を100%とした構成比で、純収支の割合が純収支率です。</p>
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
  position: relative;
  display: block;
  height: 14px;
  border-radius: 4px;
  background: var(--surface-muted, rgba(128, 128, 128, 0.15));
}
.pl-fill {
  display: block;
  height: 100%;
  border-radius: 4px;
}
.pl-tick {
  position: absolute;
  top: -2px;
  bottom: -2px;
  width: 2px;
  background: var(--text);
  opacity: 0.75;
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
.pl-delta {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin: -2px 0 4px;
  font-size: 0.8rem;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.pl-diff.is-good {
  color: #22c55e;
}
.pl-diff.is-bad {
  color: #ef4444;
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
.pl-clickable {
  cursor: pointer;
}
.pl-chevron {
  margin-left: 0.35em;
  font-size: 0.75rem;
  color: var(--muted);
}
.pl-detail {
  margin: 2px 0 8px;
  padding: 8px 10px;
  border: 1px solid var(--border, rgba(128, 128, 128, 0.3));
  border-radius: 8px;
  display: grid;
  gap: 6px;
}
.pl-cat {
  cursor: pointer;
  display: grid;
  gap: 6px;
}
.pl-cat-row {
  font-size: 0.88rem;
}
.pl-cat-label {
  white-space: normal;
  overflow-wrap: anywhere;
}
.pl-cat-delta {
  margin-top: -4px;
}
.pl-cat-empty {
  margin: 0;
  font-size: 0.85rem;
  color: var(--muted);
}
.pl-note {
  margin: 4px 0 0;
  font-size: 0.8rem;
  color: var(--text-muted, inherit);
}
</style>

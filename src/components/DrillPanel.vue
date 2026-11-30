<script setup>
import { computed, onMounted, ref } from "vue";
import { formatYen } from "@/domain/format";

/**
 * 「掘る」パネル。月次タブの中でその場に開き、閉じれば元の位置に戻る。
 * 明細は金額の大きい順（ビューモデルで整列済み）。行のバーの長さが
 * 金額の大きさ。averageYen がある場合は「いつも」との差も出す。
 * entries: [{ date, name, amountYen }]
 */
const props = defineProps({
  title: { type: String, default: "" },
  entries: { type: Array, default: () => [] },
  totalYen: { type: Number, default: 0 },
  averageYen: { type: Number, default: null },
});
const emit = defineEmits(["close", "open-detail"]);

const DISPLAY_LIMIT = 50;
const visibleEntries = computed(() => props.entries.slice(0, DISPLAY_LIMIT));
const hiddenCount = computed(() => props.entries.length - visibleEntries.value.length);
const max = computed(() => Math.max(0, ...props.entries.map((entry) => Math.abs(entry.amountYen))));
const barWidth = (entry) => (max.value ? (Math.abs(entry.amountYen) / max.value) * 100 : 0);
const signedYen = (yen) => `${yen > 0 ? "+" : ""}${formatYen(yen)}`;

const root = ref(null);
onMounted(() => {
  root.value?.scrollIntoView({ behavior: "smooth", block: "nearest" });
});
</script>

<template>
  <div ref="root" class="drill-panel">
    <div class="drill-head">
      <h4 class="drill-title">{{ title }}</h4>
      <button type="button" class="drill-close" @click="emit('close')">閉じる</button>
    </div>
    <p class="drill-summary">
      合計 <span class="amount-value">{{ formatYen(totalYen) }}</span>（{{ entries.length }}件）
      <template v-if="averageYen !== null">
        ／ いつも <span class="amount-value">{{ formatYen(averageYen) }}</span>
        ／ 差 <span class="amount-value">{{ signedYen(totalYen - averageYen) }}</span>
      </template>
    </p>
    <ul class="drill-list">
      <li v-for="entry in visibleEntries" :key="`${entry.date}-${entry.name}-${entry.amountYen}`">
        <span class="drill-date">{{ String(entry.date).slice(5) }}</span>
        <span class="drill-name">{{ entry.name }}</span>
        <span class="drill-track">
          <span class="drill-fill" :style="{ width: `${barWidth(entry)}%` }"></span>
        </span>
        <span class="drill-amount amount-value">{{ formatYen(entry.amountYen) }}</span>
      </li>
    </ul>
    <p v-if="hiddenCount > 0" class="drill-more">ほか {{ hiddenCount }} 件（金額の大きい順に {{ DISPLAY_LIMIT }} 件まで表示）</p>
    <p v-if="!entries.length" class="drill-more">該当の明細はありません</p>
    <button type="button" class="drill-open-detail" @click="emit('open-detail')">
      明細タブで開く（絞り込み・並べ替え）
    </button>
  </div>
</template>

<style scoped>
.drill-panel {
  margin-top: 14px;
  border: 2px solid var(--accent, #3b82f6);
  border-radius: 10px;
  padding: 12px 14px;
  background: var(--surface-elevated);
}
.drill-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.drill-title {
  margin: 0;
  font-size: 1rem;
}
.drill-close {
  border: 1px solid var(--border);
  border-radius: 8px;
  background: none;
  color: var(--text);
  font: inherit;
  padding: 4px 12px;
  cursor: pointer;
}
.drill-summary {
  margin: 6px 0 10px;
  font-size: 0.9rem;
}
.drill-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.drill-list li {
  display: grid;
  grid-template-columns: 3.2em 1fr minmax(40px, 18%) minmax(5.5em, auto);
  align-items: center;
  gap: 6px 10px;
}
.drill-date {
  color: var(--muted);
  font-size: 0.82rem;
  white-space: nowrap;
}
.drill-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.9rem;
}
.drill-track {
  display: block;
  height: 10px;
  border-radius: 4px;
  background: var(--surface-muted, #2a2f3a);
  overflow: hidden;
}
.drill-fill {
  display: block;
  height: 100%;
  background: #f59e0b;
}
.drill-amount {
  font-weight: 600;
  text-align: right;
  white-space: nowrap;
  font-size: 0.9rem;
}
.drill-more {
  margin: 8px 0 0;
  font-size: 0.8rem;
  color: var(--muted);
}
.drill-open-detail {
  margin-top: 10px;
  border: none;
  background: none;
  color: var(--accent, #3b82f6);
  font: inherit;
  font-size: 0.88rem;
  cursor: pointer;
  padding: 0;
  text-decoration: underline;
}
@media (max-width: 700px) {
  .drill-list li {
    grid-template-columns: 3.2em 1fr minmax(5.5em, auto);
  }
  .drill-track {
    display: none;
  }
}
</style>

<script setup>
import { computed, nextTick } from "vue";
import { formatYen } from "@/domain/format";
import CopyButton from "@/components/CopyButton.vue";
import CashFlowBarChart from "@/components/CashFlowBarChart.vue";
import CashFlowTable from "@/components/CashFlowTable.vue";
import CompositionBar from "@/components/CompositionBar.vue";
import DeviationBars from "@/components/DeviationBars.vue";
import DrillPanel from "@/components/DrillPanel.vue";
import FaceBars from "@/components/FaceBars.vue";
import IncomeChart from "@/components/IncomeChart.vue";
import MonthStrip from "@/components/MonthStrip.vue";
import RhythmStrip from "@/components/RhythmStrip.vue";
import { useCashFlowViewModel } from "@/features/cashFlow/useCashFlowViewModel";

const monthLabel = (monthKey) => {
  if (!monthKey) return "";
  const [year, month] = monthKey.split("-");
  return `${year}年${Number(month)}月`;
};

const TABS = [
  { id: "monthly", label: "月次" },
  { id: "detail", label: "明細" },
  { id: "yearly", label: "年次" },
];

const {
  loading,
  error,
  reviewList,
  monthFilter,
  typeFilter,
  largeCategoryFilter,
  smallCategoryFilter,
  searchFilter,
  includeTransfers,
  sortKey,
  sortOrder,
  filteredCashFlow,
  kpis,
  recentMonthlyData,
  pastAverages,
  uniqueMonths,
  copyTargetMonths,
  uniqueLargeCategories,
  uniqueSmallCategories,
  handleSort,
  getMonthlyMfcfJson,
  getPast12MonthSummaryJson,
  resetFilters,
  incomeRows,
  incomeLoading,
  activeTab,
  selectedMonth,
  monthKpis,
  monthlyConclusion,
  baselineProfile,
  monthComparison,
  openDetail,
  drill,
  openDrill,
  closeDrill,
  detailReturn,
  jumpToDetail,
  backToMonthly,
} = useCashFlowViewModel();

// 明細へ飛ぶときは帰り先（月次の月とスクロール位置）を残し、
// 「月次に戻る」で見ていた場所へそのまま戻れるようにする。
const jump = (params) => jumpToDetail(params, window.scrollY);
const back = async () => {
  const y = backToMonthly();
  await nextTick();
  if (y !== null) window.scrollTo({ top: y });
};
const rhythmTopCategory = (month) => {
  const row = baselineProfile.value.rhythm.find((r) => r.month === month);
  return String(row?.items[0]?.category ?? "").split("/")[0];
};

const signedYen = (yen) => `${yen > 0 ? "+" : ""}${formatYen(yen)}`;

// 「いつも」の支出構成（積み上げバー用）。色は月次収支グラフと揃える。
const compositionSegments = computed(() => [
  { label: "固定費", value: baselineProfile.value.averages.fixed, color: "#38bdf8" },
  { label: "変動費", value: baselineProfile.value.averages.variable, color: "#f59e0b" },
  { label: "特別な支出", value: baselineProfile.value.averages.special, color: "#a855f7" },
]);

// 選んだ月と「いつも」の差（金額と率）。支出は絶対値で比べる。
const monthDeltas = computed(() => {
  const base = baselineProfile.value.averages;
  const current = {
    income: monthKpis.value.income,
    expense: Math.abs(monthKpis.value.expense),
    net: monthKpis.value.net,
  };
  const make = (key) => {
    const diff = current[key] - base[key];
    return { diff, pct: base[key] > 0 ? Math.round((diff / base[key]) * 100) : null };
  };
  return { income: make("income"), expense: make("expense"), net: make("net") };
});
const deltaText = (delta) =>
  `いつもより ${signedYen(delta.diff)}${delta.pct !== null ? `（${delta.pct > 0 ? "+" : ""}${delta.pct}%）` : ""}`;

const hasDeviation = computed(() =>
  (monthComparison.value?.categories ?? []).some((category) => category.diffYen !== 0),
);
</script>

<template>
  <section>
    <p v-if="loading">読み込み中…</p>
    <p v-if="error" class="error">{{ error }}</p>

    <div class="owner-tabs" role="tablist" aria-label="キャッシュフローの切り替え">
      <button
        v-for="tab in TABS"
        :key="tab.id"
        type="button"
        role="tab"
        class="owner-tab"
        :class="activeTab === tab.id ? 'is-active' : ''"
        :aria-selected="activeTab === tab.id"
        @click="activeTab = tab.id"
      >
        {{ tab.label }}
      </button>
    </div>

    <template v-if="activeTab === 'monthly'">
    <div v-if="monthlyConclusion" class="table-wrap conclusion-card">
      <h3 class="section-title">先月（{{ monthLabel(monthlyConclusion.month) }}・確定分）の結論</h3>
      <p v-if="monthlyConclusion.isOver" class="conclusion-headline">
        生活費は平均より +{{ monthlyConclusion.overRatePct }}% です<template v-if="monthlyConclusion.topCategory">。主因は {{ monthlyConclusion.topCategory.label }} です</template>
      </p>
      <p v-else class="conclusion-headline">生活費は平常の範囲です</p>
      <p class="meta">
        生活費 <span class="amount-value">{{ formatYen(reviewList.livingCostYen) }}</span>
        ／ 直近12か月平均 <span class="amount-value">{{ formatYen(reviewList.averageLivingCostYen) }}</span>
        <template v-if="monthlyConclusion.specialTotalYen">
          ／ 特別支出 <span class="amount-value">{{ formatYen(monthlyConclusion.specialTotalYen) }}</span>（生活費とは別枠）
        </template>
      </p>
      <p v-if="monthlyConclusion.isOver" class="meta">違うところは下の「いつもとの差」で確認できます。</p>
      <p v-else class="meta">確認は以上です。閉じて大丈夫です。</p>
    </div>

    <div class="table-wrap">
      <h3 class="section-title">いつも（直近12か月平均・当月を除く）</h3>
      <div class="card-grid">
        <article class="card">
          <h2>収入</h2>
          <p class="is-positive amount-value">{{ formatYen(baselineProfile.averages.income) }}</p>
        </article>
        <article class="card">
          <h2>支出</h2>
          <p class="is-negative amount-value">{{ formatYen(baselineProfile.averages.expense) }}</p>
        </article>
        <article class="card">
          <h2>純収支</h2>
          <p :class="baselineProfile.averages.net >= 0 ? 'is-positive' : 'is-negative'" class="amount-value">
            {{ formatYen(baselineProfile.averages.net) }}
          </p>
        </article>
      </div>
      <CompositionBar :segments="compositionSegments" />

      <h4 class="sub-title">固定費の顔ぶれ</h4>
      <FaceBars
        :faces="baselineProfile.fixedFaces.slice(0, 10)"
        :months-count="baselineProfile.months.length"
        @select="(face) => openDrill({ anchor: 'baseline', largeCategory: face.large, smallCategory: face.small })"
      />

      <h4 class="sub-title">年間のリズム（月ごとの一番大きな支出）</h4>
      <RhythmStrip
        :rhythm="baselineProfile.rhythm"
        @select="(month) => (selectedMonth = month)"
        @jump="(month) => jump({ month, largeCategory: rhythmTopCategory(month) })"
      />

      <DrillPanel
        v-if="drill?.anchor === 'baseline'"
        :title="`${drill.largeCategory}${drill.smallCategory ? `/${drill.smallCategory}` : ''} の明細（直近12か月）`"
        :entries="drill.entries"
        :total-yen="drill.totalYen"
        @close="closeDrill"
        @open-detail="jump({ month: drill.month, largeCategory: drill.largeCategory, smallCategory: drill.smallCategory })"
      />
    </div>

    <CashFlowBarChart :data="recentMonthlyData" :show-net="true" :averages="pastAverages" />

    <div class="table-wrap">
      <h3 class="section-title">いつもとの差</h3>
      <MonthStrip
        :months="recentMonthlyData"
        :selected="selectedMonth"
        :average="baselineProfile.averages.expense"
        @select="(month) => (selectedMonth = month)"
      />
      <p v-if="monthComparison?.isCurrentMonth" class="meta">当月は途中経過です。差は月末まで変わります。</p>

      <div class="card-grid">
        <article class="card">
          <h2>合計収入</h2>
          <p class="is-positive amount-value">{{ formatYen(monthKpis.income) }}</p>
          <p class="delta-chip" :class="monthDeltas.income.diff >= 0 ? 'is-good' : 'is-bad'">{{ deltaText(monthDeltas.income) }}</p>
        </article>
        <article class="card">
          <h2>合計支出</h2>
          <p class="is-negative amount-value">{{ formatYen(Math.abs(monthKpis.expense)) }}</p>
          <p class="delta-chip" :class="monthDeltas.expense.diff <= 0 ? 'is-good' : 'is-bad'">{{ deltaText(monthDeltas.expense) }}</p>
        </article>
        <article class="card">
          <h2>純収支</h2>
          <p :class="monthKpis.net >= 0 ? 'is-positive' : 'is-negative'" class="amount-value">
            {{ formatYen(monthKpis.net) }}
          </p>
          <p class="delta-chip" :class="monthDeltas.net.diff >= 0 ? 'is-good' : 'is-bad'">{{ deltaText(monthDeltas.net) }}</p>
        </article>
      </div>

      <DeviationBars
        v-if="hasDeviation"
        :categories="(monthComparison?.categories ?? []).slice(0, 10)"
        @select="(category) => openDrill({ anchor: 'diff', month: selectedMonth, largeCategory: category.label, averageYen: category.averageYen })"
      />
      <p v-else class="meta">いつもとの差があるカテゴリはありませんでした。</p>

      <DrillPanel
        v-if="drill?.anchor === 'diff'"
        :title="`${monthLabel(drill.month)} ${drill.largeCategory} の明細`"
        :entries="drill.entries"
        :total-yen="drill.totalYen"
        :average-yen="drill.averageYen"
        @close="closeDrill"
        @open-detail="jump({ month: drill.month, largeCategory: drill.largeCategory, smallCategory: drill.smallCategory })"
      />

      <div v-if="monthComparison?.special.items.length" class="review-special">
        <h4>
          特別支出（生活費とは別枠）合計
          <span class="amount-value">{{ formatYen(monthComparison.special.totalYen) }}</span>
        </h4>
        <ul class="special-list">
          <li v-for="item in monthComparison.special.items" :key="`${item.date}-${item.name}`">
            <span class="special-date">{{ item.date }}</span>
            <span class="special-name">{{ item.name }}</span>
            <span class="amount-value">{{ formatYen(item.amountYen) }}</span>
          </li>
        </ul>
      </div>
    </div>
    </template>

    <template v-else-if="activeTab === 'detail'">
    <button v-if="detailReturn" type="button" class="back-to-monthly" @click="back">
      ← 月次に戻る<template v-if="detailReturn.month">（{{ monthLabel(detailReturn.month) }}を見ていました）</template>
    </button>
    <div class="filter-section table-wrap">
      <h3 class="section-title">フィルター</h3>
      <div class="filter-grid">
        <div class="filter-item">
          <label>月</label>
          <select v-model="monthFilter">
            <option value="">すべて</option>
            <option v-for="m in uniqueMonths" :key="m" :value="m">{{ m }}</option>
          </select>
        </div>
        <div class="filter-item">
          <label>種別</label>
          <select v-model="typeFilter">
            <option value="">すべて</option>
            <option value="fixed">固定費</option>
            <option value="variable">変動費</option>
            <option value="exclude">除外</option>
          </select>
        </div>
        <div class="filter-item">
          <label>大カテゴリ</label>
          <select v-model="largeCategoryFilter" @change="smallCategoryFilter = ''">
            <option value="">すべて</option>
            <option v-for="c in uniqueLargeCategories" :key="c" :value="c">{{ c }}</option>
          </select>
        </div>
        <div class="filter-item">
          <label>小カテゴリ</label>
          <select v-model="smallCategoryFilter" :disabled="!largeCategoryFilter">
            <option value="">すべて</option>
            <option v-for="c in uniqueSmallCategories" :key="c" :value="c">{{ c }}</option>
          </select>
        </div>
        <div class="filter-item search-item">
          <label>検索</label>
          <input v-model="searchFilter" type="text" placeholder="名称・カテゴリ..." />
        </div>
        <div class="filter-item transfer-toggle">
          <label>
            <input type="checkbox" v-model="includeTransfers" />
            振替を含める
          </label>
        </div>
        <div class="filter-item">
          <button class="theme-toggle" type="button" @click="resetFilters">リセット</button>
        </div>
      </div>
    </div>

    <div class="card-grid">
      <article class="card">
        <h2>合計収入</h2>
        <p class="is-positive amount-value">{{ formatYen(kpis.income) }}</p>
      </article>
      <article class="card">
        <h2>合計支出</h2>
        <p class="is-negative amount-value">{{ formatYen(Math.abs(kpis.expense)) }}</p>
      </article>
      <article class="card">
        <h2>純収支</h2>
        <p :class="kpis.net >= 0 ? 'is-positive' : 'is-negative'" class="amount-value">
          {{ formatYen(kpis.net) }}
        </p>
      </article>
    </div>

    <div class="table-wrap api-actions">
      <CopyButton
        label="📋 過去12ヶ月分のサマリをコピー"
        :copy-value="getPast12MonthSummaryJson"
        disabled-on-privacy
      />
      <CopyButton
        v-for="month in copyTargetMonths"
        :key="month"
        :label="`📋 ${month.replace('-', '')}分をコピー`"
        :copy-value="() => getMonthlyMfcfJson(month)"
        disabled-on-privacy
      />
    </div>

    <CashFlowTable
      :items="filteredCashFlow"
      :sort-key="sortKey"
      :sort-order="sortOrder"
      @sort="handleSort"
    />
    </template>

    <template v-else-if="activeTab === 'yearly'">
    <section v-if="incomeRows.length || incomeLoading" class="table-wrap">
      <h2 class="section-title">収入の推移（源泉徴収票）</h2>
      <p v-if="incomeLoading && !incomeRows.length" class="meta">読み込み中…</p>
      <IncomeChart v-if="incomeRows.length" :rows="incomeRows" />
      <table v-if="incomeRows.length">
        <thead>
          <tr>
            <th>年</th><th>支払金額</th><th>手取り</th><th>支出</th><th>手取り−支出</th><th>給与所得控除後</th>
            <th>所得控除合計</th><th>源泉徴収税額</th><th>社会保険料等</th><th>住民税（推計）</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in incomeRows" :key="row.year">
            <td>{{ row.yearLabel }}（{{ row.year }}）</td>
            <td class="amount-value">{{ formatYen(row.payment) }}</td>
            <td class="amount-value">{{ formatYen(row.net) }}</td>
            <td class="amount-value">{{ row.cashOut == null ? "—" : formatYen(row.cashOut) }}</td>
            <td class="amount-value">{{ row.netMinusCashOut == null ? "—" : formatYen(row.netMinusCashOut) }}</td>
            <td class="amount-value">{{ formatYen(row.afterDeduction) }}</td>
            <td class="amount-value">{{ formatYen(row.deductionsTotal) }}</td>
            <td class="amount-value">{{ formatYen(row.withholdingTax) }}</td>
            <td class="amount-value">{{ formatYen(row.socialInsurance) }}</td>
            <td class="amount-value">{{ row.residentTax ? formatYen(row.residentTax) : "—" }}</td>
          </tr>
        </tbody>
      </table>
      <p v-for="row in incomeRows.filter((r) => r.note)" :key="`note-${row.year}`" class="meta">
        {{ row.year }}年: {{ row.note }}
      </p>
      <p
        v-for="row in incomeRows.filter((r) => r.cashOut != null && r.cashOutMonths < 12)"
        :key="`cash-${row.year}`"
        class="meta"
      >
        {{ row.year }}年の支出は{{ row.cashOutMonths }}か月分です。
      </p>
      <p v-if="incomeRows.length" class="meta">
        正本はデータフォルダのスプレッドシート「income」です。金額は源泉徴収票の印刷値です。
        手取りは支払金額から社会保険料等・源泉徴収税額・住民税を差し引いた近似値です。住民税は源泉徴収票に含まれないため、前年の所得から川口市・埼玉県の標準税率で推計し、ふるさと納税の控除を反映した額を使っています。
        支出は Money Forward の明細から年次集計した実支出で、振替（投資を含む）と二重計上になる流れを除き、特別な支出を含みます。明細のある年のみ表示します。
        「手取り−支出」は、その年の手取りから支出を引いた額で、貯蓄や投資に回せた額の目安です。
      </p>
    </section>
    </template>
  </section>
</template>

<style scoped>
.conclusion-headline {
  font-size: 1.25rem;
  font-weight: 700;
  margin: 8px 0;
}

.sub-title {
  margin: 18px 0 8px;
  font-size: 0.95rem;
}
.back-to-monthly {
  display: block;
  width: 100%;
  margin-bottom: 12px;
  padding: 10px 14px;
  border: 1px solid var(--accent, #3b82f6);
  border-radius: 8px;
  background: var(--surface-elevated);
  color: var(--accent, #3b82f6);
  font: inherit;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}
.delta-chip {
  margin: 4px 0 0;
  font-size: 0.82rem;
  font-weight: 600;
}
.delta-chip.is-good {
  color: #22c55e;
}
.delta-chip.is-bad {
  color: #ef4444;
}

.review-special {
  margin-top: 16px;
  border-top: 1px dashed var(--border);
  padding-top: 12px;
}
.review-special h4 {
  margin: 0 0 6px;
  font-size: 0.95rem;
}
.special-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.special-list li {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 6px 10px;
  border-left: 4px solid #a855f7;
  background: var(--surface-elevated);
  border-radius: 0 8px 8px 0;
}
.special-date {
  color: var(--muted);
  font-size: 0.82rem;
  white-space: nowrap;
}
.special-name {
  flex: 1;
  min-width: 0;
}
.special-list .amount-value {
  font-weight: 700;
  white-space: nowrap;
}

.filter-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  align-items: flex-end;
}
.filter-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.filter-item label {
  font-size: 0.8rem;
  color: var(--muted);
}
.filter-item select,
.filter-item input {
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface-elevated);
  color: var(--text);
  font: inherit;
}
.search-item input {
  min-width: 200px;
}
.transfer-toggle {
  flex-direction: row;
  align-items: center;
  height: 38px;
}
.transfer-toggle label {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  color: var(--text);
  font-size: 0.9rem;
}

.api-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.chart-grid {
  display: flex;
  gap: 1.5rem;
  margin-bottom: 2rem;
}

.chart-grid > * {
  flex: 1;
  min-width: 0;
}

@media (max-width: 768px) {
  .chart-grid {
    flex-direction: column;
  }
}

@media (max-width: 700px) {
  .filter-grid {
    gap: 12px;
  }
  .search-item input {
    min-width: 100%;
  }
}
</style>

<script setup>
import { computed } from "vue";
import { formatYen } from "@/domain/format";
import CopyButton from "@/components/CopyButton.vue";
import CashFlowTable from "@/components/CashFlowTable.vue";
import PlStatement from "@/components/PlStatement.vue";
import TrendChart from "@/components/TrendChart.vue";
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

// 推移グラフ（TrendChart）の折れ線系列。棒2本（青・水色）と線の色は
// 年次・月次で共通で、系列の意味だけがタブごとに違う。
const MONTH_LINE_SERIES = [
  { key: "expense", label: "支出（キャッシュアウト）", color: "#f59e0b" },
  { key: "prevExpense", label: "前年の支出（キャッシュアウト）", color: "#f59e0b", dashed: true },
];
const YEAR_LINE_SERIES = [
  { key: "net", label: "手取り", color: "#8b5cf6" },
  { key: "withholdingTax", label: "源泉徴収税額", color: "#ef4444" },
  { key: "socialInsurance", label: "社会保険料等の金額", color: "#10b981" },
  { key: "cashOut", label: "支出（キャッシュアウト）", color: "#f59e0b" },
];

const {
  loading,
  error,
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
  plOpenSection,
  monthTotals,
  isCurrentMonth,
  canGoPrevMonth,
  canGoNextMonth,
  goPrevMonth,
  goNextMonth,
  baselineProfile,
  monthDetails,
  goToMonth,
  monthlyTrend,
  monthlyChartRows,
  yearChartRows,
  goToYear,
  selectedYear,
  yearStatement,
  yearDetails,
  isCurrentYear,
  canGoPrevYear,
  canGoNextYear,
  goPrevYear,
  goNextYear,
  isYearFilter,
  openMonthlyTab,
  openDetailTab,
  openYearlyTab,
  backToMonthly,
  backToYearly,
  jumpToCategoryDetail,
  jumpToCategoryDetailFromYear,
} = useCashFlowViewModel();

// 月次タブは入口（最新の月）から、明細タブは素の明細（全月・
// 絞り込みなし）から、いつ開いても同じ状態で始める。
const selectTab = (tab) => {
  if (tab.id === "monthly") {
    openMonthlyTab();
  } else if (tab.id === "detail") {
    openDetailTab();
  } else if (tab.id === "yearly") {
    openYearlyTab();
  } else {
    activeTab.value = tab.id;
  }
};

// 年次から来た明細（年単位の絞り込み）では、戻り先は月次ではなく年次。
const back = () => (isYearFilter.value ? backToYearly() : backToMonthly());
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
        @click="selectTab(tab)"
      >
        {{ tab.label }}
      </button>
    </div>

    <template v-if="activeTab === 'monthly'">
    <div class="table-wrap">
      <div class="month-nav">
        <button type="button" class="month-nav-button" :disabled="!canGoPrevMonth" @click="goPrevMonth">‹ 前月</button>
        <h3 class="section-title month-nav-title">{{ monthLabel(selectedMonth) }}の収支</h3>
        <button type="button" class="month-nav-button" :disabled="!canGoNextMonth" @click="goNextMonth">次月 ›</button>
      </div>
      <p v-if="isCurrentMonth" class="meta">当月は途中経過です。差は月末まで変わります。</p>
      <p class="meta">「いつも」は直近12か月（当月を除く）の月平均です。</p>
      <PlStatement :totals="monthTotals" :averages="baselineProfile.averages" :details="monthDetails" v-model:expanded-key="plOpenSection" @select="jumpToCategoryDetail" />
    </div>
    <section class="table-wrap">
      <h2 class="section-title">収支の推移（直近12か月）</h2>
      <TrendChart :rows="monthlyChartRows" :line-series="MONTH_LINE_SERIES" bar-primary-label="手取り" bar-secondary-label="手取り−支出" :selected-key="selectedMonth" :step="500000" aria-label="直近12か月の手取り・支出（キャッシュアウト）・手取り−支出の推移グラフ" @select="goToMonth" />
      <table v-if="monthlyTrend.length">
        <thead>
          <tr>
            <th>月</th><th>手取り</th><th>支出（キャッシュアウト）</th><th>手取り−支出</th><th>固定費</th><th>変動費</th><th>特別な支出</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in monthlyTrend" :key="row.month">
            <td>{{ monthLabel(row.month) }}</td>
            <td class="amount-value">{{ formatYen(row.income) }}</td>
            <td class="amount-value">{{ formatYen(row.expense) }}</td>
            <td class="amount-value">{{ formatYen(row.net) }}</td>
            <td class="amount-value">{{ formatYen(row.fixed) }}</td>
            <td class="amount-value">{{ formatYen(row.variable) }}</td>
            <td class="amount-value">{{ formatYen(row.special) }}</td>
          </tr>
        </tbody>
      </table>
      <p v-if="monthlyTrend.length" class="meta">
        正本は Money Forward の明細から月別に集計した実績です。
        支出（キャッシュアウト）は固定費・変動費・特別な支出の合計で、振替（投資を含む）と二重計上になる流れは除きます。
        「手取り−支出」は、その月の手取りから支出（キャッシュアウト）を引いた額で、貯蓄や投資に回せた額の目安です。
        オレンジの点線は前年同月の支出（キャッシュアウト）です。
      </p>
    </section>
    </template>

    <template v-else-if="activeTab === 'detail'">
    <button type="button" class="back-to-monthly" @click="back">
      <template v-if="isYearFilter">← 年次に戻る（{{ monthFilter }}年の年次）</template>
      <template v-else>← 月次に戻る<template v-if="monthFilter">（{{ monthLabel(monthFilter) }}の月次）</template></template>
    </button>
    <div class="filter-section table-wrap">
      <h3 class="section-title">フィルター</h3>
      <div class="filter-grid">
        <div class="filter-item">
          <label>月</label>
          <select v-model="monthFilter">
            <option value="">すべて</option>
            <option v-if="isYearFilter" :value="monthFilter">{{ monthFilter }}年（年単位）</option>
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

    <CashFlowTable
      :items="filteredCashFlow"
      :sort-key="sortKey"
      :sort-order="sortOrder"
      @sort="handleSort"
    />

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
    </template>

    <template v-else-if="activeTab === 'yearly'">
    <div class="table-wrap">
      <div class="month-nav">
        <button type="button" class="month-nav-button" :disabled="!canGoPrevYear" @click="goPrevYear">‹ 前年</button>
        <h3 class="section-title month-nav-title">{{ selectedYear }}年の収支</h3>
        <button type="button" class="month-nav-button" :disabled="!canGoNextYear" @click="goNextYear">次年 ›</button>
      </div>
      <p v-if="isCurrentYear" class="meta">今年は途中経過です（{{ yearStatement.months.length }}か月分）。差は年末まで変わります。</p>
      <p class="meta">「いつも」は当年を除く直近5年の平均です。途中経過の年は、同じ月までの合計で比べています。</p>
      <PlStatement :totals="yearStatement.totals" :averages="yearStatement.averages" :details="yearDetails" v-model:expanded-key="plOpenSection" @select="jumpToCategoryDetailFromYear" />
    </div>
    <section v-if="incomeRows.length || incomeLoading" class="table-wrap">
      <h2 class="section-title">収入の推移（源泉徴収票）</h2>
      <p v-if="incomeLoading && !incomeRows.length" class="meta">読み込み中…</p>
      <TrendChart v-if="incomeRows.length" :rows="yearChartRows" :line-series="YEAR_LINE_SERIES" bar-primary-label="支払金額" bar-secondary-label="手取り−支出" :selected-key="selectedYear" :step="5000000" aria-label="年収（支払金額）と手取り・源泉徴収税額・社会保険料・支出・手取りから支出を引いた額の推移グラフ" @select="goToYear" />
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
.month-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 6px;
}
.month-nav-title {
  margin: 0;
  text-align: center;
}
.month-nav-button {
  padding: 8px 14px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface-elevated);
  color: var(--text);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.month-nav-button:disabled {
  opacity: 0.4;
  cursor: default;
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

<script setup>
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import HoldingTable from "@/components/HoldingTable.vue";
import CopyButton from "@/components/CopyButton.vue";
import ExternalLinkIcon from "@/components/ExternalLinkIcon.vue";
import AssetCategoryCard from "@/components/AssetCategoryCard.vue";
import AssetTreemap from "@/components/AssetTreemap.vue";
import PieChart from "@/components/PieChart.vue";
import GoalProgressChart from "@/components/GoalProgressChart.vue";
import TrendChart from "@/components/TrendChart.vue";
import { useFireProgressViewModel } from "@/features/progress/useFireProgressViewModel";
import { formatSignedYen, formatYen } from "@/domain/format";
import { formatSignedPercent, signedClass } from "@/domain/signed";
import { useBalanceSheetViewModel } from "@/features/balanceSheet/useBalanceSheetViewModel";
import ShareSessionCard from "@/components/ShareSessionCard.vue";
import { usePortfolioStore } from "@/stores/portfolio";

const portfolioStore = usePortfolioStore();

const {
  loading,
  error,
  OWNER_FILTERS,
  selectedOwner,
  selectOwner,
  categoryCards,
  assetSegments,
  assetComposition,
  yearlyAssetChange,
  riskAssetsTotal,
  dailyMoves,
  dailyMoveTotal,
  dailyMoveClass,
  dailyMoveRatePct,
  totalProfitYen,
  totalProfitClass,
  totalProfitRatePct,
  balanceLayout,
  totals,
  assetPie,
  liabilityPie,
  regionAllocation,
  regionPie,
  totalRiskTiles,
  configs,
  stockTiles,
  fundTiles,
  pensionTiles,
  getCategoryAmount,
  enrichedHoldings,
  stockTreemapUrl,
  getMappedAssetStatusJson,
} = useBalanceSheetViewModel();

const {
  progress: progressData,
  sideProgress,
  goalChart,
} = useFireProgressViewModel();

// タブ（概要・明細・推移）は URL が正本。タブを押したら必ずそのタブの入口へ行く。
const route = useRoute();
const router = useRouter();
const TABS = [
  { id: "overview", label: "概要", path: "/balance-sheet" },
  { id: "detail", label: "明細", path: "/balance-sheet/detail" },
  { id: "trend", label: "推移", path: "/balance-sheet/trend" },
];
const activeTab = computed(
  () => TABS.find((tab) => tab.path === route.path)?.id ?? "overview",
);
const selectTab = (tab) => {
  if (tab.id !== activeTab.value) router.push(tab.path);
};

// 年ごとの資産増減グラフ（TrendChart）の行と折れ線系列。
// 棒は純収支（青）と運用損益など（水色）、線は資産の増減そのもの。
const YEAR_CHANGE_LINE_SERIES = [
  { key: "delta", label: "資産の増減", color: "#f97316" },
];
const yearlyChangeRows = computed(() =>
  yearlyAssetChange.value.map((row) => ({
    key: row.year,
    label: row.year,
    barPrimary: row.net,
    barSecondary: row.market,
    lines: { delta: row.delta },
  })),
);

// ページ内ジャンプはブラウザのアンカー移動に任せず、要素へ直接スクロールする。
// アンカー任せだと、ルーターのスクロール処理に打ち消されて先頭へ戻ることがある。
const scrollToId = (id) => {
  document.getElementById(id)?.scrollIntoView({ block: "start" });
};
</script>

<template>
  <section id="balance-sheet-top">
    <p v-if="loading">読み込み中…</p>
    <p v-if="error" class="error">{{ error }}</p>

    <div class="owner-tabs" role="tablist" aria-label="バランスシートの切り替え">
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

    <template v-if="activeTab === 'overview'">
    <section class="table-wrap">
      <div class="header-with-action">
        <h2 class="section-title">リスク資産管理（保有リスク資産・家族別統合）</h2>
        <CopyButton
          label="📋 資産状況をコピー"
          :copy-value="getMappedAssetStatusJson"
          disabled-on-privacy
        />
      </div>
      <div class="summary-row">
        <span>総資産: <strong class="amount-value is-positive">{{ formatYen(assetSegments.totalAssetsYen) }}</strong></span>
        <span>
          FIRE対象資産:
          <strong class="amount-value is-positive">{{ formatYen(assetSegments.fireTargetAssetsYen) }}</strong>
          （総資産 − 大学資金 <span class="amount-value">{{ formatYen(assetSegments.universityFundYen) }}</span>（設定値））
        </span>
        <span>
          60歳前に使いやすい資産:
          <strong class="amount-value is-positive">{{ formatYen(assetSegments.usableBefore60Yen) }}</strong>
          （総資産 − {{ assetSegments.ageLockedLabel }} <span class="amount-value">{{ formatYen(assetSegments.ageLockedYen) }}</span>）
        </span>
      </div>
      <div class="owner-tabs" role="tablist" aria-label="表示対象の切り替え">
        <button
          v-for="owner in OWNER_FILTERS"
          :key="owner.id"
          type="button"
          class="owner-tab"
          :class="selectedOwner === owner.id ? 'is-active' : ''"
          :aria-selected="selectedOwner === owner.id"
          @click="selectOwner(owner.id)"
        >
          {{ owner.label }}
        </button>
      </div>
      <div class="summary-row">
        <span>評価額合計: <strong class="amount-value is-positive">{{ formatYen(riskAssetsTotal) }}</strong></span>
        <span>
          評価損益合計:
          <strong :class="['amount-value', totalProfitClass]">{{ formatSignedYen(totalProfitYen) }}</strong>
        </span>
        <span>
          評価損益率:
          <strong :class="signedClass(totalProfitRatePct)">{{ formatSignedPercent(totalProfitRatePct) }}</strong>
        </span>
        <span>
          前日比合計:
          <strong :class="['amount-value', dailyMoveClass]">
            {{ dailyMoves.length ? formatSignedYen(dailyMoveTotal) : "-" }}<template v-if="dailyMoves.length && dailyMoveRatePct != null">（{{ formatSignedPercent(dailyMoveRatePct, 1) }}）</template>
          </strong>
        </span>
      </div>
    </section>

    <section class="card-grid">
      <AssetCategoryCard
        v-for="card in categoryCards"
        :key="card.key"
        :title="card.title"
        :amount-yen="card.amountYen"
        :count="card.count"
        :is-liability="card.isLiability"
      />
    </section>

    <section class="table-wrap balance-sheet">
      <h2 class="section-title">バランスシート</h2>
      <div class="balance-map" role="img" aria-label="左が資産、右上が負債、右下が純資産のバランスシート図">
        <article
          class="balance-item balance-assets"
          :style="{ width: `${balanceLayout.assetsWidthPct}%` }"
        >
          <h3>総資産</h3>
          <p class="amount-value">{{ formatYen(totals.assetsYen) }}</p>
        </article>
        <section class="balance-right" :style="{ width: `${balanceLayout.rightWidthPct}%` }">
          <article class="balance-item balance-liabilities" :style="{ height: `${balanceLayout.liabilitiesHeightPct}%` }">
            <h3>総負債</h3>
            <p class="amount-value">{{ formatYen(totals.liabilitiesYen) }}</p>
          </article>
          <article class="balance-item balance-net-worth" :style="{ height: `${balanceLayout.netWorthHeightPct}%` }">
            <h3>純資産</h3>
            <p class="amount-value">{{ formatYen(totals.netWorthYen) }}</p>
          </article>
        </section>
      </div>
    </section>

    <div class="chart-grid">
      <PieChart title="資産内訳（円グラフ）" :data="assetPie" />
      <PieChart title="負債内訳（円グラフ）" :data="liabilityPie" />
    </div>

    <div class="chart-grid">
      <PieChart title="実質地域配分（円グラフ）" :data="regionPie" />
      <section class="table-wrap">
        <h3 class="section-title">実質地域配分の見方</h3>
        <p class="meta">
          保有銘柄を「実質的にどの地域の資産か」で読み替えた概算です。
          現金・預金・ポイントと日本株は日本、米国株式ファンドは米国として集計し、
          オールカントリー等の指数ファンドは指数の国別構成比で按分しています。
          <template v-if="regionAllocation.effectiveDate">
            按分に使った重みの基準日は {{ regionAllocation.effectiveDate }} で、重みは毎月見直されます。
          </template>
        </p>
        <details v-if="regionAllocation.unclassified.length">
          <summary>その他・未分類の内訳（{{ regionAllocation.unclassified.length }}件）</summary>
          <table>
            <thead>
              <tr><th>銘柄・名称</th><th>金額</th></tr>
            </thead>
            <tbody>
              <tr v-for="item in regionAllocation.unclassified" :key="`${item.categoryKey}-${item.name}`">
                <td>{{ item.name }}</td>
                <td class="amount-value">{{ formatYen(item.amountYen) }}</td>
              </tr>
            </tbody>
          </table>
          <p class="meta">読み替えルールに当たらない銘柄は「その他・未分類」に入ります。新しい銘柄を買ったときは、ここに増えていないか確認してください。</p>
        </details>
        <p v-else class="meta">読み替えルールに当たらない銘柄はありません。</p>
      </section>
    </div>
    </template>

    <template v-if="activeTab === 'detail'">
    <AssetTreemap
      v-if="totalRiskTiles.length"
      title="総保有銘柄（評価額）"
      :tiles="totalRiskTiles"
    >
      <template #title>
        総保有銘柄（評価額）: <span class="amount-value is-positive">{{ formatYen(riskAssetsTotal) }}</span>
      </template>
    </AssetTreemap>

    <nav class="section-jump" aria-label="保有資産の小カテゴリ">
      <a v-for="config in configs" :key="`jump-${config.key}`" :href="`#section-${config.key}`" @click.prevent="scrollToId(`section-${config.key}`)">{{ config.title }}</a>
    </nav>

    <section v-for="config in configs.filter(c => !c.isLiability)" :id="`section-${config.key}`" :key="config.key" class="section-block">
      <AssetTreemap
        v-if="config.key === 'stocks' && stockTiles.length"
        title="保有銘柄（評価額）"
        :tiles="stockTiles"
      >
        <template #title>
          保有銘柄（評価額）: <span class="amount-value is-positive">{{ formatYen(getCategoryAmount('stocks')) }}</span>
        </template>
      </AssetTreemap>
      <AssetTreemap
        v-if="config.key === 'funds' && fundTiles.length"
        title="保有銘柄（評価額）"
        :tiles="fundTiles"
      >
        <template #title>
          保有銘柄（評価額）: <span class="amount-value is-positive">{{ formatYen(getCategoryAmount('funds')) }}</span>
        </template>
      </AssetTreemap>
      <AssetTreemap
        v-if="config.key === 'pensions' && pensionTiles.length"
        title="保有銘柄（評価額）"
        :tiles="pensionTiles"
      >
        <template #title>
          保有銘柄（評価額）: <span class="amount-value is-positive">{{ formatYen(getCategoryAmount('pensions')) }}</span>
        </template>
      </AssetTreemap>
      <HoldingTable
        :title="config.title"
        :rows="enrichedHoldings[config.key]"
        :columns="config.columns"
        :is-liability="config.isLiability"
      >
        <template #action v-if="config.key === 'stocks'">
          <a
            v-if="stockTreemapUrl"
            class="portfolio-treemap-link"
            :href="stockTreemapUrl"
            target="_blank"
            rel="noopener noreferrer"
          >
            現在の株価
            <ExternalLinkIcon />
          </a>
        </template>
      </HoldingTable>
      <p class="back-top-wrap"><a href="#balance-sheet-top" @click.prevent="scrollToId('balance-sheet-top')">↑ トップへ戻る</a></p>
    </section>

    <section v-for="config in configs.filter(c => c.isLiability)" :id="`section-${config.key}`" :key="config.key" class="section-block">
      <HoldingTable
        :title="config.title"
        :rows="enrichedHoldings[config.key]"
        :columns="config.columns"
        :is-liability="config.isLiability"
      />
      <p class="back-top-wrap"><a href="#balance-sheet-top" @click.prevent="scrollToId('balance-sheet-top')">↑ トップへ戻る</a></p>
    </section>
    </template>

    <template v-if="activeTab === 'trend'">
    <section v-if="progressData && sideProgress" class="table-wrap">
      <h2 class="section-title">推移グラフ</h2>
      <GoalProgressChart
        :actual-total="goalChart.actualTotal"
        :actual-net="goalChart.actualNet"
        :projected-total="goalChart.projectedTotal"
        :projected-net="goalChart.projectedNet"
        :composition="assetComposition"
        :goal-yen="goalChart.goalYen"
        :full-required-assets-yen="goalChart.fullRequiredAssetsYen"
        :side-required-assets-yen="goalChart.sideRequiredAssetsYen"
      />
      <p class="meta">
        棒グラフは Money Forward の資産推移による月末時点のカテゴリ別残高です。
        実績（総資産）は Money Forward の資産推移と月次スナップショット、実績（純資産）は月次スナップショットです。
        見込みは現在の前提でのシミュレーションです。
        完全FIRE・サイドFIREの必要資産ラインは、現在の前提で計算した必要資産（固定）です。
      </p>
    </section>

    <section v-if="yearlyChangeRows.length" class="table-wrap">
      <h2 class="section-title">年ごとの資産増減</h2>
      <TrendChart
        :rows="yearlyChangeRows"
        :line-series="YEAR_CHANGE_LINE_SERIES"
        bar-primary-label="純収支"
        bar-secondary-label="運用損益など"
        :step="5000000"
        aria-label="年ごとの資産増減（純収支と運用損益など）グラフ"
      />
      <p class="meta">
        資産の増減は Money Forward の資産推移による年末時点（当年は最新時点）の総資産の前年との差です。
        純収支は入出金（振替を除く）の年合計、運用損益などはその差分です。
      </p>
    </section>
    </template>

    <ShareSessionCard v-if="portfolioStore.hasSession && !portfolioStore.shareMode" />
  </section>
</template>

<style scoped>
.header-with-action {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}
.header-with-action .section-title {
  margin-bottom: 0;
}


.portfolio-treemap-link {
  display: inline-block;
  text-decoration: none;
  color: var(--link);
  border: 1px solid var(--border);
  border-radius: 999px;
  padding: 4px 10px;
  background: var(--surface-elevated);
  font-size: 0.9rem;
}
</style>

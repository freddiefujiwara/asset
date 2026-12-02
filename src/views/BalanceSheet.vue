<script setup>
import HoldingTable from "@/components/HoldingTable.vue";
import CopyButton from "@/components/CopyButton.vue";
import ExternalLinkIcon from "@/components/ExternalLinkIcon.vue";
import AssetCategoryCard from "@/components/AssetCategoryCard.vue";
import AssetTreemap from "@/components/AssetTreemap.vue";
import PieChart from "@/components/PieChart.vue";
import GoalProgressChart from "@/components/GoalProgressChart.vue";
import AssetHistoryChart from "@/components/AssetHistoryChart.vue";
import { useFireProgressViewModel } from "@/features/progress/useFireProgressViewModel";
import { formatSignedYen, formatYen } from "@/domain/format";
import { formatSignedPercent, signedClass } from "@/domain/signed";
import { useBalanceSheetViewModel } from "@/features/balanceSheet/useBalanceSheetViewModel";
import ShareSessionCard from "@/components/ShareSessionCard.vue";
import { usePortfolioStore } from "@/stores/portfolio";

const portfolioStore = usePortfolioStore();

const monthLabel = (monthKey) => {
  if (!monthKey) return "";
  const [year, month] = monthKey.split("-");
  return `${year}年${Number(month)}月`;
};

const {
  loading,
  error,
  OWNER_FILTERS,
  selectedOwner,
  selectOwner,
  categoryCards,
  assetSegments,
  largestHolding,
  balanceMonthlyChanges,
  assetHistory,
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
  trendRows,
  hasAnyTrend,
  sideDeltaLabel,
  fullDeltaLabel,
  totalGoalDeltaLabel,
  netGoalDeltaLabel,
} = useFireProgressViewModel();
</script>

<template>
  <section id="balance-sheet-top">
    <p v-if="loading">読み込み中…</p>
    <p v-if="error" class="error">{{ error }}</p>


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
      <a v-for="config in configs" :key="`jump-${config.key}`" :href="`#section-${config.key}`">{{ config.title }}</a>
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
      <p class="back-top-wrap"><a href="#balance-sheet-top">↑ トップへ戻る</a></p>
    </section>

    <section v-for="config in configs.filter(c => c.isLiability)" :id="`section-${config.key}`" :key="config.key" class="section-block">
      <HoldingTable
        :title="config.title"
        :rows="enrichedHoldings[config.key]"
        :columns="config.columns"
        :is-liability="config.isLiability"
      />
      <p class="back-top-wrap"><a href="#balance-sheet-top">↑ トップへ戻る</a></p>
    </section>

    <section v-if="assetHistory.length" class="table-wrap">
      <h2 class="section-title">資産推移（Money Forward）</h2>
      <p class="meta">Money Forward の資産推移から転載した総資産の推移です（直近は日次、それ以前は月末時点）。</p>
      <AssetHistoryChart :points="assetHistory" />
    </section>

    <section class="table-wrap">
      <h2 class="section-title">前月比（月次スナップショット）</h2>
      <template v-if="balanceMonthlyChanges.available">
        <table>
          <thead>
            <tr><th>項目</th><th>{{ monthLabel(balanceMonthlyChanges.month) }}</th><th>前月比</th></tr>
          </thead>
          <tbody>
            <tr v-for="row in balanceMonthlyChanges.rows" :key="row.key">
              <td>{{ row.label }}</td>
              <td class="amount-value">{{ formatYen(row.currentYen) }}</td>
              <td class="amount-value">{{ formatSignedYen(row.diffYen) }}<template v-if="row.diffRatePct != null">（{{ formatSignedPercent(row.diffRatePct, 1) }}）</template></td>
            </tr>
          </tbody>
        </table>
        <p class="meta">月末時点のスナップショット（{{ monthLabel(balanceMonthlyChanges.previousMonth) }} → {{ monthLabel(balanceMonthlyChanges.month) }}）で比較しています。スナップショットは世帯全体の値です。</p>
      </template>
      <p v-else class="meta">来月から表示されます（月末スナップショットが2か月分たまると表示されます）。</p>
    </section>

    <template v-if="progressData && sideProgress">
<section class="table-wrap">
        <h2 class="section-title">推移グラフ</h2>
        <GoalProgressChart
          :actual-total="goalChart.actualTotal"
          :actual-net="goalChart.actualNet"
          :projected-total="goalChart.projectedTotal"
          :projected-net="goalChart.projectedNet"
          :goal-yen="goalChart.goalYen"
          :full-required-assets-yen="goalChart.fullRequiredAssetsYen"
          :side-required-assets-yen="goalChart.sideRequiredAssetsYen"
        />
        <p class="meta">
          実績は月次スナップショット、見込みは現在の前提でのシミュレーションです。
          完全FIRE・サイドFIREの必要資産ラインは、現在の前提で計算した必要資産（固定）です。
        </p>
      </section>

<section class="table-wrap">
        <h2 class="section-title">推移（到達率と到達見込み）</h2>
        <template v-if="hasAnyTrend">
          <table>
            <thead>
              <tr>
                <th>月</th><th>FIRE対象資産</th><th>到達率</th>
                <th>到達見込み（サイドFIRE）</th><th>到達見込み（完全FIRE）</th>
                <th>到達見込み（金融資産1億円）</th><th>到達見込み（純金融資産1億円）</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in trendRows" :key="row.month">
                <td>{{ monthLabel(row.month) }}</td>
                <td class="amount-value">{{ formatYen(row.fireTargetAssetsYen) }}</td>
                <td>{{ row.progressRate != null ? `${(row.progressRate * 100).toFixed(1)}%` : "—" }}</td>
                <td>{{ row.sideProjectedLabel }}</td>
                <td>{{ row.fullProjectedLabel }}</td>
                <td>{{ row.totalGoalProjectedLabel }}</td>
                <td>{{ row.netGoalProjectedLabel }}</td>
              </tr>
            </tbody>
          </table>
          <p v-if="sideDeltaLabel" class="meta">サイドFIRE: {{ sideDeltaLabel }}</p>
          <p v-if="fullDeltaLabel" class="meta">完全FIRE: {{ fullDeltaLabel }}</p>
          <p v-if="totalGoalDeltaLabel" class="meta">金融資産1億円: {{ totalGoalDeltaLabel }}</p>
          <p v-if="netGoalDeltaLabel" class="meta">純金融資産1億円: {{ netGoalDeltaLabel }}</p>
          <p class="meta">到達率は、必要資産を現在の前提で計算した値で固定して比較しています。</p>
          <p class="meta">
            到達見込みは、各月の資産・収支（12か月平均）を現在の前提（利回り・月額投資など）で
            エンジンに差し替えて振り返り計算したものです。前提が当時と異なるため、
            当時の見込みそのものではありません。
          </p>
        </template>
        <p v-else class="meta">
          推移は来月から表示されます（月末スナップショットが2か月分たまると表示されます）。
        </p>
      </section>
    </template>

    <section v-if="largestHolding" class="table-wrap">
      <h2 class="section-title">集中の確認</h2>
      <p class="meta">
        最大の保有銘柄は {{ largestHolding.categoryTitle }}「{{ largestHolding.name }}」で
        <span class="amount-value">{{ formatYen(largestHolding.amountYen) }}</span>、
        リスク資産（<span class="amount-value">{{ formatYen(largestHolding.riskAssetsTotalYen) }}</span>）の
        <strong>{{ largestHolding.ratioOfRiskAssetsPct !== null ? `${largestHolding.ratioOfRiskAssetsPct.toFixed(1)}%` : "-" }}</strong>
        を占めます（評価損益 <span class="amount-value">{{ formatSignedYen(largestHolding.profitYen) }}</span>）。
        偏りの確認用で、売買の指示ではありません。
      </p>
    </section>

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

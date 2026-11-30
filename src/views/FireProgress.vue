<script setup>
import { RouterLink } from "vue-router";
import { formatYen } from "@/domain/format";
import GoalProgressChart from "@/components/GoalProgressChart.vue";
import IncomeChart from "@/components/IncomeChart.vue";
import { useFireProgressViewModel } from "@/features/progress/useFireProgressViewModel";

const {
  loading,
  error,
  progress,
  sideProgress,
  fullProgress,
  sideScenarios,
  bothReached,
  primaryProgress,
  secondaryProgress,
  trendRows,
  hasAnyTrend,
  sideDeltaLabel,
  fullDeltaLabel,
  assetGoals,
  totalGoal,
  netGoal,
  goalChart,
  totalGoalDeltaLabel,
  netGoalDeltaLabel,
  milestones,
  incomeRows,
  incomeLoading,
  universityFundYen,
} = useFireProgressViewModel();

const monthLabel = (monthKey) => {
  if (!monthKey) return "";
  const [year, month] = monthKey.split("-");
  return `${year}年${Number(month)}月`;
};
</script>

<template>
  <section>
    <p v-if="loading">読み込み中…</p>
    <p v-if="error" class="error">{{ error }}</p>

    <template v-if="progress && sideProgress">
      <section class="table-wrap">
        <h2 class="section-title">
          <template v-if="bothReached">FIRE進捗</template>
          <template v-else-if="primaryProgress">FIRE進捗（{{ primaryProgress.label }}が主指標）</template>
          <template v-else>FIRE進捗</template>
        </h2>
        <p v-if="bothReached" class="meta">
          サイドFIRE・完全FIREともに、現在の前提ではすでに到達可能な水準です。
          前提を変えて試す場合は <RouterLink to="/fire">FIRE計算</RouterLink> を使ってください。
        </p>
        <p v-else-if="primaryProgress?.kind === 'full'" class="meta">
          サイドFIRE（週3勤務で手取り年収 {{ formatYen(progress.sideFireAnnualIncomeYen) }} の収入が続く場合）は、
          現在の前提ではすでに到達可能な水準のため、主指標を完全FIRE（収入ゼロ前提）に切り替えています。
          完全FIREは総資産を対象に計算しています。
          前提を変えて試す場合は <RouterLink to="/fire">FIRE計算</RouterLink> を使ってください。
        </p>
        <p v-else class="meta">
          前提: 週3勤務で手取り年収 {{ formatYen(progress.sideFireAnnualIncomeYen) }} の収入が続く場合。
          FIRE対象資産は総資産から大学資金 {{ formatYen(universityFundYen) }} を除いた額です。
          前提を変えて試す場合は <RouterLink to="/fire">FIRE計算</RouterLink> を使ってください。
        </p>

        <template v-if="primaryProgress">
          <div class="progress-headline">
            <div>
              <p class="progress-rate amount-value">
                {{ primaryProgress.progressRatePct != null ? `${primaryProgress.progressRatePct.toFixed(1)}%` : "—" }}
              </p>
              <p class="meta">{{ primaryProgress.rateLabel }}</p>
            </div>
            <div class="progress-bar" role="img" :aria-label="`${primaryProgress.label}到達率`">
              <div
                class="progress-bar-fill"
                :style="{ width: `${Math.min(100, Math.max(0, primaryProgress.progressRatePct ?? 0))}%` }"
              ></div>
            </div>
          </div>

          <table>
            <tbody>
              <tr>
                <th>総資産</th>
                <td class="amount-value">{{ formatYen(progress.totalAssetsYen) }}</td>
              </tr>
              <tr v-if="primaryProgress.baseAssetsLabel">
                <th>{{ primaryProgress.baseAssetsLabel }}</th>
                <td class="amount-value">{{ formatYen(primaryProgress.baseAssetsYen) }}</td>
              </tr>
              <tr>
                <th>必要資産（{{ primaryProgress.label }}）</th>
                <td class="amount-value">{{ primaryProgress.requiredAssetsYen != null ? formatYen(primaryProgress.requiredAssetsYen) : "—" }}</td>
              </tr>
              <tr>
                <th>あと必要</th>
                <td class="amount-value">{{ primaryProgress.gapYen != null ? formatYen(primaryProgress.gapYen) : "—" }}</td>
              </tr>
              <tr>
                <th>到達見込み</th>
                <td>
                  <template v-if="primaryProgress.alreadyReached">
                    現在の前提では、すでに到達可能な水準です
                  </template>
                  <template v-else-if="primaryProgress.reached">
                    あと{{ primaryProgress.durationLabel }}（{{ primaryProgress.dateLabel }}・{{ primaryProgress.ageLabel }}時点）
                  </template>
                  <template v-else>現在の前提では見込みが立ちません</template>
                </td>
              </tr>
            </tbody>
          </table>
        </template>

        <table v-else-if="bothReached">
          <tbody>
            <tr>
              <th>総資産</th>
              <td class="amount-value">{{ formatYen(progress.totalAssetsYen) }}</td>
            </tr>
            <tr>
              <th>FIRE対象資産（大学資金を除く）</th>
              <td class="amount-value">{{ formatYen(progress.fireTargetAssetsYen) }}</td>
            </tr>
            <tr>
              <th>サイドFIRE</th>
              <td>
                到達率 {{ sideProgress.progressRatePct != null ? `${sideProgress.progressRatePct.toFixed(1)}%` : "—" }}
                ・現在の前提では到達可能な水準です
              </td>
            </tr>
            <tr>
              <th>完全FIRE</th>
              <td>
                到達率 {{ fullProgress.progressRatePct != null ? `${fullProgress.progressRatePct.toFixed(1)}%` : "—" }}
                ・現在の前提では到達可能な水準です
              </td>
            </tr>
          </tbody>
        </table>

        <p v-if="secondaryProgress" class="meta">
          補助指標（{{ secondaryProgress.label }}<template v-if="secondaryProgress.kind === 'full'">・収入ゼロ前提</template><template v-else>・週3勤務で手取り年収 {{ formatYen(progress.sideFireAnnualIncomeYen) }} の収入が続く前提</template>）:
          <template v-if="secondaryProgress.achieved">
            達成済み（到達率 {{ secondaryProgress.progressRatePct != null ? `${secondaryProgress.progressRatePct.toFixed(1)}%` : "—" }}・現在の前提では到達可能な水準です）
          </template>
          <template v-else>
            到達率 {{ secondaryProgress.progressRatePct != null ? `${secondaryProgress.progressRatePct.toFixed(1)}%` : "—" }}
            ・必要資産
            <span class="amount-value">{{ secondaryProgress.requiredAssetsYen != null ? formatYen(secondaryProgress.requiredAssetsYen) : "—" }}</span>
            <template v-if="secondaryProgress.reached">
              ・あと{{ secondaryProgress.durationLabel }}（{{ secondaryProgress.dateLabel }}・{{ secondaryProgress.ageLabel }}時点）
            </template>
            <template v-else>・現在の前提では見込みが立ちません</template>
          </template>
        </p>
      </section>

      <section v-if="assetGoals && totalGoal && netGoal" class="table-wrap">
        <h2 class="section-title">目標別の達成度</h2>
        <table>
          <thead>
            <tr><th>目標</th><th>現在の額</th><th>達成度</th><th>達成見込み</th></tr>
          </thead>
          <tbody>
            <tr>
              <th>サイドFIRE</th>
              <td class="amount-value">{{ formatYen(progress.fireTargetAssetsYen) }}</td>
              <td>
                {{ sideProgress?.progressRatePct != null ? `${sideProgress.progressRatePct.toFixed(1)}%` : "—" }}
              </td>
              <td>
                <template v-if="sideProgress?.alreadyReached">達成済み（現在の前提では到達可能な水準です）</template>
                <template v-else-if="sideProgress?.reached">{{ sideProgress.dateLabel }}（あと{{ sideProgress.durationLabel }}）</template>
                <template v-else>現在の前提では見込みが立ちません</template>
              </td>
            </tr>
            <tr>
              <th>完全FIRE</th>
              <td class="amount-value">{{ formatYen(progress.totalAssetsYen) }}</td>
              <td>
                {{ fullProgress?.progressRatePct != null ? `${fullProgress.progressRatePct.toFixed(1)}%` : "—" }}
              </td>
              <td>
                <template v-if="fullProgress?.alreadyReached">達成済み（現在の前提では到達可能な水準です）</template>
                <template v-else-if="fullProgress?.reached">{{ fullProgress.dateLabel }}（あと{{ fullProgress.durationLabel }}）</template>
                <template v-else>現在の前提では見込みが立ちません</template>
              </td>
            </tr>
            <tr>
              <th>金融資産1億円</th>
              <td class="amount-value">{{ formatYen(assetGoals.totalAssetsYen) }}</td>
              <td>
                {{ totalGoal.progressRatePct != null ? `${totalGoal.progressRatePct.toFixed(1)}%` : "—" }}
              </td>
              <td>
                <template v-if="totalGoal.alreadyReached">達成済み</template>
                <template v-else-if="totalGoal.reached">{{ totalGoal.dateLabel }}（あと{{ totalGoal.durationLabel }}）</template>
                <template v-else>現在の前提では見込みが立ちません</template>
              </td>
            </tr>
            <tr>
              <th>純金融資産1億円</th>
              <td class="amount-value">{{ formatYen(assetGoals.netAssetsYen) }}</td>
              <td>
                {{ netGoal.progressRatePct != null ? `${netGoal.progressRatePct.toFixed(1)}%` : "—" }}
              </td>
              <td>
                <template v-if="netGoal.alreadyReached">達成済み</template>
                <template v-else-if="netGoal.reached">{{ netGoal.dateLabel }}（あと{{ netGoal.durationLabel }}）</template>
                <template v-else>現在の前提では見込みが立ちません</template>
              </td>
            </tr>
          </tbody>
        </table>
        <p class="meta">
          1億円目標の見込みは、FIRE計算と同じ前提（月額投資・想定利回り・収入・支出）で
          働き続けた場合のシミュレーションです。純資産の見込みでは、住宅ローン残高が
          毎月の返済額ずつ均等に減るものとして近似しています（利息を分離できないため、
          実際の残高推移とは異なります）。ローン以外の負債は一定とみなしています。
        </p>
      </section>

      <section v-if="sideScenarios.length" class="table-wrap">
        <h2 class="section-title">サイドFIRE（収入別の見込み）</h2>
        <table>
          <thead>
            <tr><th>継続収入（手取り年収）</th><th>額面の目安</th><th>到達率</th><th>到達見込み</th></tr>
          </thead>
          <tbody>
            <tr v-for="scenario in sideScenarios" :key="scenario.annualIncomeYen">
              <th>
                {{ formatYen(scenario.annualIncomeYen) }}
                <template v-if="scenario.isCurrentPremise">（現在の前提）</template>
              </th>
              <td>約{{ formatYen(scenario.grossEstimateYen) }}</td>
              <td>
                {{ scenario.progressRatePct != null ? `${scenario.progressRatePct.toFixed(1)}%` : "—" }}
              </td>
              <td>
                <template v-if="scenario.alreadyReached">達成済み（現在の前提では到達可能な水準です）</template>
                <template v-else-if="scenario.reached">{{ scenario.dateLabel }}（あと{{ scenario.durationLabel }}・{{ scenario.ageLabel }}時点）</template>
                <template v-else>現在の前提では見込みが立ちません</template>
              </td>
            </tr>
          </tbody>
        </table>
        <p class="meta">
          FIRE後の継続収入だけを変えた場合の見込みです。生活費・想定利回りなどの
          その他の前提は現在の前提のままです。継続収入は手取りで、計算では税金や
          社会保険料を引かずに生活費と相殺しています。額面の目安は、給与所得者で
          社会保険に加入する前提の簡易計算（扶養控除などは含みません）です。
        </p>
      </section>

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

      <section class="table-wrap">
        <h2 class="section-title">節目の年表</h2>
        <ul class="milestone-list">
          <li v-for="milestone in milestones" :key="milestone.id">
            <strong>{{ milestone.dateLabel }}</strong>（{{ milestone.ageLabel }}）: {{ milestone.label }}
          </li>
        </ul>
      </section>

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
.progress-headline {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.progress-rate {
  font-size: 2rem;
  font-weight: 700;
  margin: 0;
}

.progress-bar {
  flex: 1;
  min-width: 160px;
  height: 12px;
  background: var(--border);
  border-radius: 999px;
  overflow: hidden;
}

.progress-bar-fill {
  height: 100%;
  background: var(--primary);
}

.milestone-list {
  margin: 0;
  padding-left: 18px;
}

.milestone-list li {
  margin: 4px 0;
}
</style>

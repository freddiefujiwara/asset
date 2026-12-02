<script setup>
import { useFireSimulatorViewModel } from "@/features/fireSimulator/useFireSimulatorViewModel";
import { useFireProgressViewModel } from "@/features/progress/useFireProgressViewModel";

const {
  loading,
  error,
  formatYen,
  CopyButton,
  FireSimulationTable,
  FireSimulationChart,
  monthlyInvestment,
  annualReturnRate,
  currentAge,
  includeInflation,
  inflationRate,
  includeTax,
  taxRate,
  postFireExtraExpense,
  retirementLumpSumAtFire,
  manualPostFireFirstYearExtraExpense,
  useAutoFirstYearExtra,
  withdrawalRate,
  includeBonus,
  firePortfolio,
  initialAssets,
  riskAssets,
  cashAssets,
  monthsOfCash,
  past12MonthSummary,
  manualMonthlyExpense,
  useAutoExpense,
  manualRegularMonthlyIncome,
  manualAnnualBonus,
  useAutoIncome,
  useAutoBonus,
  mortgageMonthlyPayment,
  mortgagePayoffDate,
  monthlyExpense,
  monthlyIncome,
  annualInvestment,
  annualSavings,
  annualSimulationData,
  annualChartTabs,
  annualChartTab,
  selectedSideFire,
  displayedAnnualData,
  displayedAnnotations,
  fireAchievementMonth,
  fireAchievementAge,
  estimatedMonthlyPensionAt60,
  requiredAssetsAtFire,
  chartAnnotations,
  fireDate,
  formatMonths,
  algorithmExplanationSegments,
  copyConditionsAndAlgorithm,
  copyAnnualTable,
  mortgageOptions,
  sideFireTrajectories,
  SideFireTrajectoryChart,
} = useFireSimulatorViewModel();

const {
  progress,
  sideProgress,
  fullProgress,
  sideScenarios,
  bothReached,
  primaryProgress,
  secondaryProgress,
  assetGoals,
  totalGoal,
  netGoal,
  milestones,
  universityFundYen,
} = useFireProgressViewModel();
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
          前提は下のシミュレータで変えて試せます。
        </p>
        <p v-else-if="primaryProgress?.kind === 'full'" class="meta">
          サイドFIRE（週3勤務で手取り年収 <span class="amount-value">{{ formatYen(progress.sideFireAnnualIncomeYen) }}</span> の収入が続く場合）は、
          現在の前提ではすでに到達可能な水準のため、主指標を完全FIRE（収入ゼロ前提）に切り替えています。
          完全FIREは総資産を対象に計算しています。
          前提は下のシミュレータで変えて試せます。
        </p>
        <p v-else class="meta">
          前提: 週3勤務で手取り年収 <span class="amount-value">{{ formatYen(progress.sideFireAnnualIncomeYen) }}</span> の収入が続く場合。
          FIRE対象資産は総資産から大学資金 <span class="amount-value">{{ formatYen(universityFundYen) }}</span> を除いた額です。
          前提は下のシミュレータで変えて試せます。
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
          補助指標（{{ secondaryProgress.label }}<template v-if="secondaryProgress.kind === 'full'">・収入ゼロ前提</template><template v-else>・週3勤務で手取り年収 <span class="amount-value">{{ formatYen(progress.sideFireAnnualIncomeYen) }}</span> の収入が続く前提</template>）:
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
                <span class="amount-value">{{ formatYen(scenario.annualIncomeYen) }}</span>
                <template v-if="scenario.isCurrentPremise">（現在の前提）</template>
              </th>
              <td>約<span class="amount-value">{{ formatYen(scenario.grossEstimateYen) }}</span></td>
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
        <h2 class="section-title">節目の年表</h2>
        <ul class="milestone-list">
          <li v-for="milestone in milestones" :key="milestone.id">
            <strong>{{ milestone.dateLabel }}</strong>（{{ milestone.ageLabel }}）: {{ milestone.label }}
          </li>
        </ul>
      </section>
    </template>

    <div class="filter-section table-wrap">
      <div class="header-with-action">
        <h3 class="section-title">シミュレーション引数</h3>
      </div>
      <div class="fire-form-grid">
        <div class="filter-item">
          <label>毎月の投資額 (円)</label>
          <input v-model.number="monthlyInvestment" type="number" step="10000" />
        </div>
        <div class="filter-item">
          <label>期待リターン (年率 %)</label>
          <input v-model.number="annualReturnRate" type="number" step="0.1" class="is-public" />
        </div>
        <div class="filter-item">
          <label>現在の年齢</label>
          <input v-model.number="currentAge" type="number" class="is-public" />
        </div>
        <div class="filter-item">
          <label>取り崩し率 (%)</label>
          <input v-model.number="withdrawalRate" type="number" step="0.1" class="is-public" />
        </div>
        <div class="filter-item expense-item">
          <div class="label-row">
            <label>生活費 (月額)</label>
            <label class="auto-toggle is-public">
              <input type="checkbox" v-model="useAutoExpense" class="is-public" /> 自動算出
            </label>
          </div>
          <input v-model.number="manualMonthlyExpense" type="number" step="10000" :disabled="useAutoExpense" />
          <div v-if="useAutoExpense && past12MonthSummary.monthCount > 0" class="expense-breakdown">
            <details>
              <summary>算出内訳 ({{ past12MonthSummary.monthCount }}ヶ月平均)</summary>
              <div class="breakdown-content">
                <div class="breakdown-row total-row">
                  <span class="cat-name">固定費 (合計)</span>
                  <span class="cat-amount amount-value">{{ formatYen(past12MonthSummary.avgFixedMonthly) }}</span>
                </div>
                <div class="breakdown-row total-row">
                  <span class="cat-name">変動費 (合計)</span>
                  <span class="cat-amount amount-value">{{ formatYen(past12MonthSummary.avgVariableMonthly) }}</span>
                </div>
                <hr class="breakdown-divider" />
                <div v-for="item in past12MonthSummary.monthlyLivingExpenses.breakdown" :key="item.name" class="breakdown-row">
                  <span class="cat-name">{{ item.name }}</span>
                  <span class="cat-amount amount-value">{{ formatYen(item.amount) }}</span>
                </div>
                <div v-if="past12MonthSummary.monthlyLivingExpenses.averageSpecial > 0" class="special-info">
                  <span class="meta">※ 特別な支出 (平均 <span class="amount-value">{{ formatYen(past12MonthSummary.monthlyLivingExpenses.averageSpecial) }}</span>) は除外済み</span>
                </div>
              </div>
            </details>
          </div>
        </div>
        <div class="filter-item expense-item">
          <div class="label-row">
            <label>定期収入 (月額)</label>
            <label class="auto-toggle is-public">
              <input type="checkbox" v-model="useAutoIncome" class="is-public" /> 自動算出
            </label>
          </div>
          <input v-model.number="manualRegularMonthlyIncome" type="number" step="10000" :disabled="useAutoIncome" />
          <div v-if="useAutoIncome && past12MonthSummary.monthCount > 0" class="expense-breakdown">
            <details>
              <summary>算出内訳 ({{ past12MonthSummary.monthCount }}ヶ月平均)</summary>
              <div class="breakdown-content">
                <div v-for="item in past12MonthSummary.monthlyRegularIncome.breakdown" :key="item.name" class="breakdown-row">
                  <span class="cat-name">{{ item.name }}</span>
                  <span class="cat-amount amount-value">{{ formatYen(item.amount) }}</span>
                </div>
              </div>
            </details>
          </div>
        </div>
        <div class="filter-item expense-item">
          <div class="label-row">
            <label>ボーナス (年額)</label>
            <div class="toggle-group">
              <label class="auto-toggle is-public">
                <input type="checkbox" v-model="useAutoBonus" class="is-public" /> 自動算出
              </label>
              <label class="auto-toggle is-public">
                <input type="checkbox" v-model="includeBonus" class="is-public" /> ボーナスを考慮
              </label>
            </div>
          </div>
          <input v-model.number="manualAnnualBonus" type="number" step="10000" :disabled="useAutoBonus || !includeBonus" />
          <div v-if="useAutoBonus && past12MonthSummary.monthCount > 0" class="expense-breakdown">
            <details>
              <summary>算出内訳 ({{ past12MonthSummary.monthCount }}ヶ月平均)</summary>
              <div class="breakdown-content">
                <div v-for="item in past12MonthSummary.annualBonus.breakdown" :key="item.name" class="breakdown-row">
                  <span class="cat-name">{{ item.name }}</span>
                  <span class="cat-amount amount-value">{{ formatYen(item.amount) }}</span>
                </div>
              </div>
            </details>
          </div>
        </div>
        <div class="filter-item">
          <label>住宅ローン月額 (円)</label>
          <input v-model.number="mortgageMonthlyPayment" type="number" step="10000" />
        </div>
        <div class="filter-item">
          <label>ローン完済年月</label>
          <select v-model="mortgagePayoffDate" class="date-select">
            <option v-for="opt in mortgageOptions" :key="opt.val" :value="opt.val">
              {{ opt.label }}
            </option>
          </select>
        </div>
        <div class="filter-item">
          <label class="is-public">インフレ考慮</label>
          <div style="display: flex; gap: 8px; align-items: center;">
            <input type="checkbox" v-model="includeInflation" class="is-public" />
            <input v-if="includeInflation" v-model.number="inflationRate" type="number" step="0.1" style="width: 60px;" class="is-public" />
            <span v-if="includeInflation" class="is-public">%</span>
          </div>
        </div>
        <div class="filter-item">
          <label class="is-public">税金考慮</label>
          <div style="display: flex; gap: 8px; align-items: center;">
            <input type="checkbox" v-model="includeTax" class="is-public" />
            <input v-if="includeTax" v-model.number="taxRate" type="number" step="0.1" style="width: 80px;" class="is-public" />
            <span v-if="includeTax" class="is-public">%</span>
          </div>
        </div>
        <div class="filter-item">
          <label>FIRE後の社会保険料・税(月額)</label>
          <input v-model.number="postFireExtraExpense" type="number" step="5000" />
        </div>
        <div class="filter-item expense-item">
          <div class="label-row">
            <label>FIRE達成時の退職金 (円)</label>
          </div>
          <input v-model.number="retirementLumpSumAtFire" type="number" step="100000" />
        </div>
        <div class="filter-item expense-item">
          <div class="label-row">
            <label>FIRE1年目の追加支出 (年額)</label>
            <label class="auto-toggle is-public">
              <input type="checkbox" v-model="useAutoFirstYearExtra" class="is-public" /> 自動算出
            </label>
          </div>
          <input v-model.number="manualPostFireFirstYearExtraExpense" type="number" step="100000" :disabled="useAutoFirstYearExtra" />
          <div v-if="useAutoFirstYearExtra" class="expense-breakdown" style="font-size: 0.7rem; color: var(--muted); padding: 4px;">
            ※ 年間収入の15%相当（社会保険料・住民税のスパイク分）
          </div>
        </div>
      </div>

      <div class="copy-actions">
        <CopyButton
          label="📋 条件とアルゴリズムをコピー"
          :copy-value="copyConditionsAndAlgorithm"
          disabled-on-privacy
        />
      </div>

      <div class="initial-summary">
        <details>
          <summary>条件の確認</summary>
          <div class="initial-summary-grid">
            <div>
              <span class="meta">総金融資産:</span>
              <span class="amount-value" style="margin-left: 8px;">{{ formatYen(initialAssets) }}</span>
            </div>
            <div>
              <span class="meta">うちリスク資産:</span>
              <span class="amount-value" style="margin-left: 8px;">{{ formatYen(riskAssets) }}</span>
              <span class="meta"> ({{ (initialAssets > 0) ? ((riskAssets / initialAssets) * 100).toFixed(1) : 0 }}% / 総資産比)</span>
            </div>
            <div>
              <span class="meta">現金資産:</span>
              <span class="amount-value" style="margin-left: 8px;">{{ formatYen(cashAssets) }}</span>
              <span class="meta"> (生活費の{{ monthsOfCash.toFixed(1) }}ヶ月分)</span>
            </div>
            <div>
              <span class="meta">推定年間支出:</span>
              <span class="amount-value" style="margin-left: 8px;">{{ formatYen(monthlyExpense * 12) }}</span>
              <div v-if="useAutoExpense" style="font-size: 0.7rem; margin-top: 4px;">
                <span class="meta">内訳(月平均): </span>
                <span class="amount-value">固定{{ formatYen(past12MonthSummary.avgFixedMonthly) }}</span> /
                <span class="amount-value">変動{{ formatYen(past12MonthSummary.avgVariableMonthly) }}</span>
              </div>
            </div>
            <div>
              <span class="meta">推定年間収入:</span>
              <span class="amount-value" style="margin-left: 8px;">{{ formatYen(monthlyIncome * 12) }}</span>
            </div>
            <div>
              <span class="meta">年間投資額:</span>
              <span class="amount-value" style="margin-left: 8px;">{{ formatYen(annualInvestment) }}</span>
            </div>
            <div>
              <span class="meta">年間貯金額:</span>
              <span class="amount-value" style="margin-left: 8px;">{{ formatYen(annualSavings) }}</span>
            </div>
            <div>
              <span class="meta">うちボーナス:</span>
              <span class="amount-value" style="margin-left: 8px;">{{ formatYen(annualBonus) }}</span>
            </div>
            <div>
              <span class="meta">必要資産目安:</span>
              <span class="amount-value" style="margin-left: 8px;">{{ formatYen(requiredAssetsAtFire) }}</span>
              <span class="meta"> ({{ fireAchievementAge }}歳時点・100歳寿命)</span>
            </div>
            <div>
              <span class="meta">ローン完済年月:</span>
              <span style="margin-left: 8px;">{{ mortgagePayoffDate || '設定なし' }}</span>
            </div>
            <div>
              <span class="meta">期待リターン:</span>
              <span style="margin-left: 8px;">{{ annualReturnRate }}%</span>
            </div>
            <div>
              <span class="meta">取り崩し率:</span>
              <span style="margin-left: 8px;">{{ withdrawalRate }}%</span>
            </div>
            <div v-if="includeInflation">
              <span class="meta">インフレ率:</span>
              <span style="margin-left: 8px;">{{ inflationRate }}%</span>
            </div>
            <div v-if="includeTax">
              <span class="meta">税率:</span>
              <span style="margin-left: 8px;">{{ taxRate }}%</span>
            </div>
            <div>
              <span class="meta">FIRE後追加支出:</span>
              <span class="amount-value" style="margin-left: 8px;">{{ formatYen(postFireExtraExpense) }}</span>
            </div>
          </div>
        </details>
      </div>

      <div class="initial-summary" style="margin-top: 0; border-top: none;">
        <details>
          <summary>FIREアルゴリズムの詳細</summary>
          <div class="algorithm-details" style="font-size: 0.8rem; color: var(--muted); margin-top: 10px; line-height: 1.6; white-space: pre-wrap;">
            <template v-for="(seg, idx) in algorithmExplanationSegments" :key="idx">
              <span v-if="seg.type === 'amount'" class="amount-value">{{ seg.value }}</span>
              <span v-else>{{ seg.value }}</span>
            </template>
          </div>
        </details>
      </div>
    </div>

    <div class="card-grid">
      <article class="card">
        <h2>FIRE達成まで</h2>
        <p class="is-positive">{{ formatMonths(fireAchievementMonth) }}</p>
        <p class="meta">達成予定: {{ fireDate(fireAchievementMonth) }}</p>
      </article>
      <article class="card">
        <h2>FIRE達成年齢</h2>
        <p class="is-positive">{{ fireAchievementAge }}歳</p>
        <p class="meta">現在 {{ currentAge }}歳</p>
      </article>
      <article class="card">
        <h2>FIRE達成に必要な資産</h2>
        <p class="is-positive amount-value">{{ formatYen(requiredAssetsAtFire) }}</p>
        <p class="meta">
          あといくら必要か:
          <span class="amount-value">{{ formatYen(requiredAssetsAtFire - firePortfolio.netWorthYen) }}</span>
        </p>
      </article>
      <article class="card">
        <h2>60歳時点の毎月の年金受給額（見込み）</h2>
        <p class="amount-value">{{ formatYen(estimatedMonthlyPensionAt60) }}</p>
        <p class="meta">{{ fireAchievementAge }}歳でFIREした場合の概算</p>
      </article>
    </div>

    <div class="owner-tabs" role="tablist" aria-label="年齢別収支・資産推移の切り替え" style="margin-top: 24px;">
      <button
        v-for="tab in annualChartTabs"
        :key="tab.id"
        type="button"
        class="owner-tab"
        :class="annualChartTab === tab.id ? 'is-active' : ''"
        :aria-selected="annualChartTab === tab.id"
        @click="annualChartTab = tab.id"
      >
        {{ tab.label }}
      </button>
    </div>
    <p v-if="selectedSideFire && selectedSideFire.switchAge != null" class="meta" style="margin-bottom: 8px;">
      {{ selectedSideFire.switchAge }}歳でサイドFIREに切り替えた場合の推移です。切り替えまでは通常勤務を続ける前提です。継続収入は切り替え後の支出から差し引く形で計算しているため、給与収入のバーは出ません。
    </p>
    <p v-else-if="selectedSideFire" class="meta" style="margin-bottom: 8px;">
      この継続収入では、100歳まで資産が持つ切り替え時期が見込めませんでした。通常勤務を続けた場合の推移です。
    </p>
    <div class="main-visualization" style="margin-top: 0;">
      <FireSimulationChart :data="displayedAnnualData" :annotations="displayedAnnotations" />
      <div class="copy-actions table-copy-action">
        <CopyButton
          label="📋 年齢別収支推移表をコピー"
          :copy-value="copyAnnualTable"
          disabled-on-privacy
        />
      </div>
      <FireSimulationTable :data="displayedAnnualData" />
    </div>

    <div v-if="sideFireTrajectories.length" class="side-fire-section">
      <h3 class="section-title">サイドFIRE（今すぐ切り替えた場合の資産推移）</h3>
      <p class="meta">
        今すぐ週3勤務に切り替え、手取り年収が続く前提で100歳まで試算した資産推移です。
        前提（生活費・利回り・インフレ等）は上のシミュレーション引数と同じで、
        開始資産はFIRE対象資産（総資産から大学資金を除いた額）です。
        継続収入は、エンジンの都合で「FIRE後の追加支出」から差し引く形で計算しています。
      </p>
      <SideFireTrajectoryChart :trajectories="sideFireTrajectories" />
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>手取り年収</th><th>100歳まで持つか</th><th>100歳時点の資産</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="trajectory in sideFireTrajectories" :key="trajectory.annualIncomeYen">
              <td>{{ Math.round(trajectory.annualIncomeYen / 10000) }}万円</td>
              <td>{{ trajectory.depletedAge == null ? "持つ" : `${trajectory.depletedAge}歳で尽きる` }}</td>
              <td class="amount-value">{{ formatYen(trajectory.finalAssetsYen) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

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

.fire-form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 16px;
  align-items: flex-end;
}
.header-with-action {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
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
.filter-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.filter-item label {
  font-size: 0.85rem;
  color: var(--muted);
}
.filter-item input[type="number"],
.filter-item .date-select {
  padding: 8px 12px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface-elevated);
  color: var(--text);
  font: inherit;
}
.label-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.toggle-group {
  display: flex;
  gap: 8px;
  align-items: center;
}
.auto-toggle {
  display: flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  font-size: 0.75rem !important;
  color: var(--primary) !important;
}
.auto-toggle input {
  cursor: pointer;
}
.expense-breakdown {
  margin-top: 8px;
  background: var(--surface);
  border-radius: 4px;
  padding: 4px 8px;
  border: 1px solid var(--border);
}
.expense-breakdown summary {
  font-size: 0.75rem;
  cursor: pointer;
  color: var(--muted);
  user-select: none;
}
.initial-summary {
  margin-top: 14px;
  border-top: 1px solid var(--border);
  padding-top: 10px;
}
.initial-summary summary {
  font-size: 0.8rem;
  color: var(--muted);
  cursor: pointer;
}
.initial-summary-grid {
  margin-top: 10px;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 12px;
}
.breakdown-content {
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 0.75rem;
}
.breakdown-row {
  display: flex;
  justify-content: space-between;
  border-bottom: 1px dashed var(--border);
  padding-bottom: 2px;
}
.total-row {
  font-weight: bold;
  color: var(--primary);
  border-bottom: 1px solid var(--border);
}
.breakdown-divider {
  margin: 4px 0;
  border: none;
  border-top: 1px solid var(--border);
}
.special-info {
  margin-top: 4px;
  font-size: 0.7rem;
  color: var(--muted);
}
.card h2 {
    font-size: 0.9rem;
    color: var(--muted);
    margin-bottom: 8px;
}
.card p {
    font-size: 1.5rem;
    font-weight: bold;
    margin: 4px 0;
}
.card.highlight {
    border: 2px solid var(--primary);
}
.main-visualization {
  margin-top: 24px;
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.copy-actions {
  margin-top: 12px;
  display: flex;
  justify-content: flex-end;
}

.table-copy-action {
  margin-top: 0;
  margin-bottom: -10px;
}

.calculate-btn {
  background: var(--primary);
  color: white;
  border: none;
  padding: 10px 20px;
  border-radius: 6px;
  cursor: pointer;
  font-weight: bold;
  width: 100%;
  transition: opacity 0.2s;
}

.calculate-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.calculate-btn:hover:not(:disabled) {
  opacity: 0.9;
}
</style>

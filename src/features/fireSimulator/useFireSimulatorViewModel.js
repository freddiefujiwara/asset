import { computed, onMounted, ref, watch } from "vue";
import { storeToRefs } from "pinia";
import { usePortfolioData } from "@/composables/usePortfolioData";
import { useFireSimulatorStore } from "@/stores/fireSimulator";
import { formatYen } from "@/domain/format";
import { calculateAge, getUserBirthDate } from "@/domain/family";
import { getMilestoneMonthKey } from "@/domain/familyConfig";
import CopyButton from "@/components/CopyButton.vue";
import { useFireBaseParams } from "@/features/fireSimulator/useFireBaseParams";
import {
  generateGrowthTable,
  generateAnnualSimulation,
  calculateMonthlyPension,
  runMonteCarloSimulation,
  calculateDaughterAssetsBreakdown,
  generateAlgorithmExplanationSegments,
} from "@/domain/fire";
import FireSimulationTable from "@/components/FireSimulationTable.vue";
import FireSimulationChart from "@/components/FireSimulationChart.vue";
import {
  createMortgageOptions,
  fireDate,
  formatMonths,
  buildAnnualTableJson,
  buildConditionsAndAlgorithmJson,
} from "@/features/fireSimulator/formatters";
import { buildSideFireTrajectories, buildSideFireAnnualSimulations } from "@/domain/progress";
import SideFireTrajectoryChart from "@/components/SideFireTrajectoryChart.vue";

// サイドFIREの検証用に比べる手取り年収（円）。
const SIDE_FIRE_SCENARIO_INCOMES_YEN = [4000000, 3000000, 2000000, 1000000];

export function useFireSimulatorViewModel() {
  const { data, loading, error, store } = usePortfolioData();
  const fireSimulatorStore = useFireSimulatorStore();

  // The simulator's estimates run over the past 12 months of mfcf
  // rows; upgrade a recent-scope dataset when the screen is shown.
  onMounted(() => {
    store.ensureFullData();
  });

  const {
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
    useMonteCarlo,
    monteCarloTrials,
    monteCarloVolatility,
    monteCarloSeed,
    manualMonthlyExpense,
    useAutoExpense,
    manualRegularMonthlyIncome,
    manualAnnualBonus,
    useAutoIncome,
    useAutoBonus,
    mortgageMonthlyPayment,
    mortgagePayoffDate,
    firePortfolio,
    initialAssets,
    riskAssets,
    cashAssets,
    past12MonthSummary,
    autoMonthlyExpense,
    autoRegularMonthlyIncome,
    autoAnnualBonus,
    autoMortgageMonthlyPayment,
    monthlyExpense,
    regularMonthlyIncome,
    annualBonus,
    monthlyIncome,
  } = storeToRefs(fireSimulatorStore);

  const annualInvestment = computed(() => monthlyInvestment.value * 12);
  const annualSavings = computed(() => Math.max(0, (monthlyIncome.value - monthlyExpense.value - monthlyInvestment.value) * 12));
  const monthsOfCash = computed(() => (monthlyExpense.value > 0 ? cashAssets.value / monthlyExpense.value : 0));

  const { baseParams, postFireFirstYearExtraExpense } = useFireBaseParams();
  const simulationParams = computed(() => ({
    ...baseParams.value,
    initialAssets: initialAssets.value,
    riskAssets: riskAssets.value,
  }));

  const growthData = computed(() => generateGrowthTable(simulationParams.value));
  const annualSimulationData = computed(() => generateAnnualSimulation(simulationParams.value));

  // サイドFIREの収入別の資産推移（今すぐ切り替えた場合）。
  // 前提は進捗画面のサイドFIRE判定と同じで、推移そのものを見るための比較。
  const sideFireTrajectories = computed(() =>
    data.value
      ? buildSideFireTrajectories({
          portfolio: data.value,
          baseParams: baseParams.value,
          annualIncomesYen: SIDE_FIRE_SCENARIO_INCOMES_YEN,
        })
      : [],
  );

  // 年齢別収支・資産推移グラフのタブ切り替え。通常のシミュレーションと、
  // サイドFIRE（今すぐ切り替え）の収入別を同じグラフで比べる。
  const sideFireAnnualSimulations = computed(() =>
    data.value
      ? buildSideFireAnnualSimulations({
          portfolio: data.value,
          baseParams: baseParams.value,
          annualIncomesYen: SIDE_FIRE_SCENARIO_INCOMES_YEN,
        })
      : [],
  );

  const annualChartTabs = computed(() => [
    { id: "default", label: "通常" },
    ...sideFireAnnualSimulations.value.map((simulation) => ({
      id: `side-${simulation.annualIncomeYen}`,
      label: `手取り${Math.round(simulation.annualIncomeYen / 10000)}万円`,
      annualIncomeYen: simulation.annualIncomeYen,
    })),
  ]);
  const annualChartTab = ref("default");

  const displayedAnnualData = computed(() => {
    const selected = sideFireAnnualSimulations.value.find(
      (simulation) => `side-${simulation.annualIncomeYen}` === annualChartTab.value,
    );
    return selected ? selected.annualData : annualSimulationData.value;
  });

  const fireAchievementMonth = computed(() => growthData.value.fireReachedMonth);
  const fireAchievementAge = computed(() => Math.floor(currentAge.value + fireAchievementMonth.value / 12));
  const pensionAnnualAtFire = computed(() => calculateMonthlyPension(60, fireAchievementAge.value) * 12);
  const estimatedMonthlyPensionAt60 = computed(() => calculateMonthlyPension(60, fireAchievementAge.value));

  const requiredAssetsAtFire = computed(() => {
    const fireMonth = fireAchievementMonth.value;
    if (fireMonth < 0 || fireMonth >= 1200) return 0;
    const firePoint = growthData.value.table.find((row) => row.month === fireMonth);
    return Math.round(firePoint?.assets ?? 0);
  });

  const mortgagePayoffAge = computed(() => {
    if (!mortgagePayoffDate.value) return null;
    const payoff = new Date(`${mortgagePayoffDate.value}-01`);
    return calculateAge(getUserBirthDate(), payoff);
  });

  const daughterIndependenceAge = computed(() =>
    calculateAge(getUserBirthDate(), new Date(`${getMilestoneMonthKey("daughter-independence")}-01`)),
  );

  const chartAnnotations = computed(() => {
    const list = [];
    if (fireAchievementMonth.value > 0 && fireAchievementMonth.value < 1200) {
      list.push({ age: fireAchievementAge.value, label: "FIRE達成" });
    }
    list.push({ age: 60, label: "年金開始(本人)" });
    list.push({ age: 62, label: "年金開始(妻)" });
    list.push({ age: daughterIndependenceAge.value, label: "娘の独立" });
    if (mortgagePayoffAge.value) {
      list.push({ age: mortgagePayoffAge.value, label: "ローン完済" });
    }
    return list;
  });

  // サイドFIREのタブでは「FIRE達成」の節目が意味を持たないため除く。
  const displayedAnnotations = computed(() =>
    annualChartTab.value === "default"
      ? chartAnnotations.value
      : chartAnnotations.value.filter((annotation) => annotation.label !== "FIRE達成"),
  );

  const daughterBreakdown = computed(() => calculateDaughterAssetsBreakdown(data.value));

  const algorithmExplanationSegments = computed(() =>
    generateAlgorithmExplanationSegments({
      daughterBreakdown: daughterBreakdown.value,
      fireAchievementAge: fireAchievementAge.value,
      pensionAnnualAtFire: pensionAnnualAtFire.value,
      withdrawalRatePct: withdrawalRate.value,
      postFireExtraExpenseMonthly: postFireExtraExpense.value,
      postFireFirstYearExtraExpense: postFireFirstYearExtraExpense.value,
      retirementLumpSumAtFire: retirementLumpSumAtFire.value,
      useMonteCarlo: useMonteCarlo.value,
      monteCarloTrials: monteCarloTrials.value,
      monteCarloVolatilityPct: monteCarloVolatility.value,
    }),
  );

  const algorithmExplanationFull = computed(() => algorithmExplanationSegments.value.map((seg) => seg.value).join(""));

  const monteCarloResults = ref(null);
  const isCalculatingMonteCarlo = ref(false);

  const runMonteCarlo = () => {
    if (!useMonteCarlo.value) {
      monteCarloResults.value = null;
      return;
    }
    isCalculatingMonteCarlo.value = true;
    setTimeout(() => {
      monteCarloResults.value = runMonteCarloSimulation(simulationParams.value, {
        trials: monteCarloTrials.value,
        annualVolatility: monteCarloVolatility.value / 100,
        seed: monteCarloSeed.value,
      });
      isCalculatingMonteCarlo.value = false;
    }, 10);
  };

  watch(useMonteCarlo, (val) => {
    if (!val) {
      monteCarloResults.value = null;
    }
  });

  const conditionsPayload = computed(() => ({
    totalFinancialAssetsYen: initialAssets.value,
    riskAssetsYen: riskAssets.value,
    cashAssetsYen: cashAssets.value,
    estimatedAnnualExpenseYen: monthlyExpense.value * 12,
    estimatedAnnualIncomeYen: monthlyIncome.value * 12,
    annualInvestmentYen: annualInvestment.value,
    annualSavingsYen: annualSavings.value,
    annualBonusYen: annualBonus.value,
    requiredAssetsAtFireYen: requiredAssetsAtFire.value,
    fireAchievementMonth: fireAchievementMonth.value,
    fireAchievementAge: fireAchievementAge.value,
    mortgagePayoffDate: mortgagePayoffDate.value || null,
    expectedAnnualReturnRatePercent: annualReturnRate.value,
    includeInflation: includeInflation.value,
    inflationRatePercent: inflationRate.value,
    includeTax: includeTax.value,
    taxRatePercent: taxRate.value,
    withdrawalRatePercent: withdrawalRate.value,
    postFireExtraExpenseMonthlyYen: postFireExtraExpense.value,
    postFireFirstYearExtraExpenseYen: postFireFirstYearExtraExpense.value,
    retirementLumpSumAtFireYen: retirementLumpSumAtFire.value,
    mortgageMonthlyPaymentYen: mortgageMonthlyPayment.value,
  }));

  const copyConditionsAndAlgorithm = () =>
    JSON.stringify(
      buildConditionsAndAlgorithmJson({
        conditions: conditionsPayload.value,
        monteCarloResults: monteCarloResults.value,
        monteCarloVolatility: monteCarloVolatility.value,
        monteCarloSeed: monteCarloSeed.value,
        estimatedMonthlyPensionAt60: estimatedMonthlyPensionAt60.value,
        pensionAnnualAtFire: pensionAnnualAtFire.value,
        fireAchievementAge: fireAchievementAge.value,
        algorithmExplanation: algorithmExplanationFull.value,
      }),
      null,
      2,
    );

  const copyAnnualTable = () => JSON.stringify(buildAnnualTableJson(annualSimulationData.value), null, 2);

  return {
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
    useMonteCarlo,
    monteCarloTrials,
    monteCarloVolatility,
    monteCarloSeed,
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
    postFireFirstYearExtraExpense,
    growthData,
    annualSimulationData,
    annualChartTabs,
    annualChartTab,
    displayedAnnualData,
    displayedAnnotations,
    sideFireTrajectories,
    SideFireTrajectoryChart,
    fireAchievementMonth,
    fireAchievementAge,
    pensionAnnualAtFire,
    estimatedMonthlyPensionAt60,
    requiredAssetsAtFire,
    chartAnnotations,
    fireDate,
    formatMonths,
    isCalculatingMonteCarlo,
    runMonteCarlo,
    monteCarloResults,
    algorithmExplanationSegments,
    copyConditionsAndAlgorithm,
    copyAnnualTable,
    mortgageOptions: computed(() => createMortgageOptions()),
  };
}

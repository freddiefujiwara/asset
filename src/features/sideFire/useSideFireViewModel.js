import { computed, ref } from "vue";
import { useSideFireInputs } from "./useSideFireInputs";
import {
  DEFAULT_INFLATION_RATE,
  DEFAULT_SPENDING_SAFETY_MARGIN_RATE,
  INFLATION_RATE_OPTIONS,
  RETURN_RATE_OPTIONS,
  SIDE_FIRE_SCENARIO_INCOMES_YEN,
  SPENDING_SAFETY_MARGIN_OPTIONS,
  buildSideFireScenarios,
} from "@/domain/sideFire";
import { getSideFireAnnualIncomeYen } from "@/domain/familyConfig";

const monthLabel = (monthKey) => {
  if (!monthKey) return "—";
  const [year, month] = monthKey.split("-").map(Number);
  return `${year}年${month}月`;
};

const ageLabel = (age) =>
  age.ageExtraMonths ? `${age.ageYears}歳${age.ageExtraMonths}か月` : `${age.ageYears}歳`;

/**
 * サイドFIRE予測画面（/fire）のビューモデル。
 * 前提は実績データから自動で組み立て（useSideFireInputs）、
 * 画面で変えられるのは利回り・物価上昇率・支出の安全余裕だけ。
 */
export function useSideFireViewModel() {
  const { data, loading, error, inputs } = useSideFireInputs();
  const annualReturnRate = ref(0.04);
  const inflationRate = ref(DEFAULT_INFLATION_RATE);
  const spendingSafetyMarginRate = ref(DEFAULT_SPENDING_SAFETY_MARGIN_RATE);

  const scenarios = computed(() =>
    inputs.value
      ? buildSideFireScenarios(inputs.value, {
          annualReturnRate: annualReturnRate.value,
          inflationRate: inflationRate.value,
          spendingSafetyMarginRate: spendingSafetyMarginRate.value,
          recordYearlyFlow: true,
        })
      : [],
  );

  // 年ごとの収支グラフ・表で表示するシナリオ（既定は家族設定のサイド収入）。
  const flowIncomeSelection = ref(null);
  const selectedFlowIncomeYen = computed(() => {
    const preferred = flowIncomeSelection.value ?? getSideFireAnnualIncomeYen();
    return SIDE_FIRE_SCENARIO_INCOMES_YEN.includes(preferred)
      ? preferred
      : SIDE_FIRE_SCENARIO_INCOMES_YEN[SIDE_FIRE_SCENARIO_INCOMES_YEN.length - 1];
  });
  const selectFlowIncome = (yen) => {
    flowIncomeSelection.value = yen;
  };
  const selectedScenario = computed(
    () =>
      scenarios.value.find(
        (entry) => entry.annualIncomeYen === selectedFlowIncomeYen.value,
      ) ?? null,
  );
  const selectedYearlyFlow = computed(() => selectedScenario.value?.yearlyFlow ?? []);
  // 収支グラフ・表の前提になる卒業年齢（100歳まで持つ最も早い卒業）。
  const selectedFlowGraduation = computed(() => {
    const graduation = selectedScenario.value?.flowGraduation;
    if (!graduation) return null;
    return {
      ageYears: graduation.ageYears,
      label: ageLabel(graduation),
      monthLabel: monthLabel(graduation.monthKey),
      viable: graduation.viable,
    };
  });

  return {
    data,
    loading,
    error,
    inputs,
    annualReturnRate,
    returnRateOptions: RETURN_RATE_OPTIONS,
    inflationRate,
    inflationRateOptions: INFLATION_RATE_OPTIONS,
    spendingSafetyMarginRate,
    spendingSafetyMarginOptions: SPENDING_SAFETY_MARGIN_OPTIONS,
    flowIncomeOptions: SIDE_FIRE_SCENARIO_INCOMES_YEN,
    selectedFlowIncomeYen,
    selectFlowIncome,
    selectedYearlyFlow,
    selectedFlowGraduation,
  };
}

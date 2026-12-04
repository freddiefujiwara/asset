import { computed, ref } from "vue";
import { useSideFireInputs } from "./useSideFireInputs";
import { formatYen } from "@/domain/format";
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

  const cards = computed(() =>
    scenarios.value.map((scenario) => {
      const { atFifty } = scenario;
      return {
        annualIncomeYen: scenario.annualIncomeYen,
        title:
          scenario.annualIncomeYen === 0
            ? "完全FIRE（サイド収入なし）"
            : `サイド収入 年${scenario.annualIncomeYen / 10000}万円`,
        earliestLabel: scenario.earliestGraduation
          ? `${monthLabel(scenario.earliestGraduation.monthKey)}（${ageLabel(scenario.earliestGraduation)}）`
          : "見込みなし",
        earliestNote: scenario.earliestGraduation
          ? "この時期から週5勤務を卒業できる"
          : "65歳で卒業しても100歳まで持たない",
        earliestAgeMonths: scenario.earliestGraduation
          ? scenario.earliestGraduation.ageYears * 12 + scenario.earliestGraduation.ageExtraMonths
          : null,
        atFiftyMain: atFifty.survives
          ? "50歳で卒業できる"
          : "50歳で卒業すると持たない",
        atFiftySub: atFifty.survives
          ? atFifty.coverageRate != null
            ? `到達率 ${Math.round(atFifty.coverageRate * 100)}%（必要資産 ${formatYen(atFifty.requiredAssetsYen)} ÷ 50歳時点の見込み ${formatYen(atFifty.projectedAssetsYen)}）`
            : `50歳時点の見込み ${formatYen(atFifty.projectedAssetsYen)}`
          : atFifty.depletionAge
            ? `${ageLabel(atFifty.depletionAge)}で資産が尽きる`
            : "",
        atFiftySurvives: atFifty.survives,
        depletionAgeMonths: atFifty.depletionAge
          ? atFifty.depletionAge.ageYears * 12 + atFifty.depletionAge.ageExtraMonths
          : null,
        coverageRate: atFifty.coverageRate,
      };
    }),
  );

  // グラフ中心の表示用：シナリオ色は資産推移グラフと揃える。
  const SCENARIO_COLORS = ["#8b5cf6", "#3b82f6", "#10b981", "#f59e0b", "#ef4444"];
  const barPct = (ageMonths, minMonths, maxMonths) =>
    Math.min(100, Math.max(0, ((ageMonths - minMonths) / (maxMonths - minMonths)) * 100));

  // 「いつ卒業できるか」の横バー（45歳〜65歳、50歳に目標ライン）。
  const graduationBars = computed(() =>
    cards.value.map((card, index) => ({
      title: card.title,
      color: SCENARIO_COLORS[index % SCENARIO_COLORS.length],
      pct: card.earliestAgeMonths != null ? barPct(card.earliestAgeMonths, 45 * 12, 65 * 12) : 0,
      label: card.earliestLabel,
      note: card.earliestNote,
    })),
  );
  const GRADUATION_TARGET_PCT = barPct(50 * 12, 45 * 12, 65 * 12);

  // 「50歳で卒業したら何歳まで持つか」の横バー（50歳〜100歳）。
  const enduranceBars = computed(() =>
    cards.value.map((card, index) => ({
      title: card.title,
      color: SCENARIO_COLORS[index % SCENARIO_COLORS.length],
      pct: card.atFiftySurvives
        ? 100
        : card.depletionAgeMonths != null
          ? barPct(card.depletionAgeMonths, 50 * 12, 100 * 12)
          : 0,
      label: card.atFiftySurvives
        ? card.coverageRate != null
          ? `100歳まで持つ（到達率 ${Math.round(card.coverageRate * 100)}%）`
          : "100歳まで持つ"
        : card.atFiftySub,
    })),
  );

  // 資産推移グラフ用（50歳卒業プランの年次推移をシナリオ別に重ねる）。
  const trajectories = computed(() =>
    scenarios.value.map((scenario) => ({
      annualIncomeYen: scenario.annualIncomeYen,
      yearly: scenario.trajectory,
    })),
  );

  const assumptions = computed(() => {
    const value = inputs.value;
    if (!value) return [];
    const basisYears = value.spendingBasis.map((row) => row.year).join("〜");
    return [
      {
        label: "FIRE対象資産",
        value: `${formatYen(value.fireAssetsYen)}（総資産 ${formatYen(value.totalAssetsYen)} − 大学資金 ${formatYen(value.totalAssetsYen - value.fireAssetsYen)}）`,
      },
      {
        label: "本人の手取り",
        value: `${value.userSalaryYear}年 ${formatYen(value.userSalaryAnnualYen)}（源泉徴収の実績）`,
      },
      {
        label: "支出",
        value: `年 ${formatYen(value.spendingAnnualYen)}（${basisYears}年の年間支出の平均）`,
      },
      {
        label: "妻の給与",
        value: `年 ${formatYen(value.spouseSalaryAnnualYen)}（${monthLabel(value.spouseSalaryWindow.startMonthKey)}〜${monthLabel(value.spouseSalaryWindow.endMonthKey)}の実績）。2027年12月まで`,
      },
      {
        label: "住宅ローン返済",
        value: value.mortgagePayoffMonthKey
          ? `月 ${formatYen(value.mortgageMonthlyYen)}（${monthLabel(value.mortgagePayoffMonthKey)}の完済後は支出から外れる）`
          : "なし",
      },
      {
        label: "学費",
        value: value.daughterIndependenceMonthKey
          ? `月 ${formatYen(value.educationMonthlyYen)}（${monthLabel(value.daughterIndependenceMonthKey)}の独立後は支出から外れる）`
          : "なし",
      },
      {
        label: "娘の独立後の生活費",
        value: value.daughterIndependenceMonthKey
          ? `独立後は食費・通信費・衣服美容・日用品が3人分から2人分へ（2/3）になり、月 ${formatYen(value.independenceLivingReductionMonthlyYen)} 減る`
          : "なし",
      },
      {
        label: "年金",
        value: "卒業後・60歳から受給（現行の年金計算を流用。妻の基礎年金は本人が62歳の時点から上乗せ）",
      },
      { label: "サイド収入", value: "70歳まで続く前提。金額は手取り" },
      {
        label: "利回り",
        value: `年 ${(annualReturnRate.value * 100).toFixed(0)}%（リスク資産 ${formatYen(value.riskAssetsYen)} にだけ適用。現金は増えない前提）`,
      },
      {
        label: "物価上昇率",
        value: `年 ${(inflationRate.value * 100).toFixed(0)}%（住宅ローン以外の支出に適用。年金とサイド収入は金額固定のまま）`,
      },
      {
        label: "支出の安全余裕",
        value: `住宅ローン以外の支出に +${(spendingSafetyMarginRate.value * 100).toFixed(0)}% を上乗せ`,
      },
      {
        label: "税金",
        value: `取り崩し時に、リスク資産の含み益の部分へ ${(value.taxRateOnGains * 100).toFixed(3)}% を課税（含み益は現在の評価損益から算出）`,
      },
      {
        label: "FIRE後の追加支出",
        value: `月 ${formatYen(value.postFireExtraMonthlyYen)}（国民健康保険・国民年金・固定資産税等の目安）`,
      },
      {
        label: "FIRE初年度の追加支出",
        value: `年 ${formatYen(value.postFireFirstYearExtraYen)}（前年の世帯年収の15%。卒業後の12か月に按分）`,
      },
      {
        label: "退職金",
        value: `卒業時に ${formatYen(value.retirementLumpSumYen)} を見込みとして加算（会社の制度はあるが実額は未確認のため、旧前提の見込み額）`,
      },
      {
        label: "毎月の投資",
        value: `勤務中のみ 月 ${formatYen(value.monthlyInvestmentSelfYen + value.monthlyInvestmentSpouseYen)}（妻の分は2027年12月まで）`,
      },
    ];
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
    cards,
    graduationBars,
    graduationTargetPct: GRADUATION_TARGET_PCT,
    enduranceBars,
    trajectories,
    flowIncomeOptions: SIDE_FIRE_SCENARIO_INCOMES_YEN,
    selectedFlowIncomeYen,
    selectFlowIncome,
    selectedYearlyFlow,
    selectedFlowGraduation,
    assumptions,
  };
}

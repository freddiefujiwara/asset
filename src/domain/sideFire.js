import { calculateMonthlyPension } from "./fire/pension";
import {
  getMilestoneMonthKey,
  getMonthlyInvestmentHouseholdYen,
  getMonthlyInvestmentSelfYen,
  getUniversityFundYen,
  getUserBirthDate,
} from "./familyConfig";
import { riskAssetSummary } from "./holdings";

// サイドFIRE予測の前提（2026-12-04 に本人が決定）。
// 旧 FIRE シミュレータの手入力パラメータは全て捨て、キャッシュフローと
// バランスシートの実績だけから前提を組み立てる。
export const SIDE_FIRE_SCENARIO_INCOMES_YEN = [0, 1000000, 2000000, 3000000, 4000000];
export const SPOUSE_WORK_END_MONTH_KEY = "2027-12"; // 妻は2027年いっぱいで退職
export const SIDE_INCOME_END_AGE = 70; // サイド収入は70歳まで
export const SIMULATION_END_AGE = 100; // 100歳まで持つかを判定する
export const GRADUATION_SEARCH_END_AGE = 65; // 卒業時期の探索は65歳まで
export const DEFAULT_ANNUAL_RETURN_RATE = 0.04;
export const RETURN_RATE_OPTIONS = [0.03, 0.04, 0.05];
// 安全策（旧エンジンから移植）。物価上昇は住宅ローン以外の支出に掛け、
// 年金とサイド収入は金額固定のままにする（保守側）。
export const DEFAULT_INFLATION_RATE = 0.02;
export const INFLATION_RATE_OPTIONS = [0, 0.01, 0.02, 0.03];
export const DEFAULT_SPENDING_SAFETY_MARGIN_RATE = 0.1;
export const SPENDING_SAFETY_MARGIN_OPTIONS = [0, 0.1, 0.2];
// 取り崩し時の税金は、リスク資産の含み益の部分にだけ 20.315% を掛ける。
export const TAX_RATE_ON_GAINS = 0.20315;
// FIRE後の追加支出（国民健康保険・国民年金・固定資産税等の目安、旧前提）。
export const POST_FIRE_EXTRA_MONTHLY_YEN = 60000;
// FIRE初年度の追加支出は、前年の世帯年収の15%（旧前提の自動推計）。
export const FIRST_YEAR_EXTRA_INCOME_RATIO = 0.15;
// 退職金は旧前提の見込み額。会社の制度はあるが実額は未確認のため、
// 前提パネルで「見込み」と明示する。
export const RETIREMENT_LUMP_SUM_YEN = 3000000;
// 妻の給与の識別（mfcf の明細名）。前提パネルに算出額と期間を表示し、
// 転職などで途切れたら気付けるようにする。
export const SPOUSE_SALARY_NAME_PATTERN = "サンプル商事";

const SPENDING_BASIS_YEARS = 3;
const LOOKBACK_MONTHS = 12;
// 娘の独立後に2/3へ逓減する生活費カテゴリ（旧エンジンから移植）。
const INDEPENDENCE_REDUCTION_CATEGORIES = ["食費/", "通信費/", "衣服・美容/", "日用品/"];

// ---- 月キー（"YYYY-MM"）と年齢のヘルパー ----

const pad2 = (value) => String(value).padStart(2, "0");

export function monthKeyOf(year, month) {
  return `${year}-${pad2(month)}`;
}

function parseMonthKey(monthKey) {
  const [year, month] = String(monthKey).split("-").map(Number);
  return { year, month };
}

export function addMonthsToKey(monthKey, count) {
  const { year, month } = parseMonthKey(monthKey);
  const total = year * 12 + (month - 1) + count;
  return monthKeyOf(Math.floor(total / 12), (total % 12) + 1);
}

export function monthsBetween(fromKey, toKey) {
  const from = parseMonthKey(fromKey);
  const to = parseMonthKey(toKey);
  return (to.year - from.year) * 12 + (to.month - from.month);
}

// その月の月末時点で満何か月か（誕生日が月末日より後ならまだ達しない）。
export function ageMonthsAt(birthDate, monthKey) {
  const [birthYear, birthMonth, birthDay] = String(birthDate).split("-").map(Number);
  const { year, month } = parseMonthKey(monthKey);
  let months = (year - birthYear) * 12 + (month - birthMonth);
  const lastDay = new Date(year, month, 0).getDate();
  if (lastDay < birthDay) months -= 1;
  return months;
}

function monthKeyAtAge(birthDate, startMonthKey, targetAgeMonths) {
  let monthKey = startMonthKey;
  while (ageMonthsAt(birthDate, monthKey) < targetAgeMonths) {
    monthKey = addMonthsToKey(monthKey, 1);
  }
  return monthKey;
}

const ageLabelOf = (ageMonths) => ({
  ageYears: Math.floor(ageMonths / 12),
  ageExtraMonths: ageMonths % 12,
});

// ---- 前提の組み立て（実績データ → 入力） ----

/**
 * 直近12か月（明細のある最新月を末月とし、今月が含まれる場合は
 * 前月までの12か月）の明細から、妻の給与・ローン返済・学費を集計する。
 */
function summarizeLookback(cashFlow, startMonthKey) {
  const entries = Array.isArray(cashFlow) ? cashFlow : [];
  let latestMonthKey = null;
  for (const entry of entries) {
    const key = String(entry?.date ?? "").slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(key) && (latestMonthKey === null || key > latestMonthKey)) {
      latestMonthKey = key;
    }
  }
  const empty = {
    windowStartMonthKey: null,
    windowEndMonthKey: null,
    spouseSalaryAnnualYen: 0,
    mortgageMonthlyYen: 0,
    educationMonthlyYen: 0,
    independenceLivingReductionMonthlyYen: 0,
  };
  if (latestMonthKey === null) return empty;
  const endMonthKey =
    latestMonthKey >= startMonthKey ? addMonthsToKey(startMonthKey, -1) : latestMonthKey;
  const windowStartMonthKey = addMonthsToKey(endMonthKey, -(LOOKBACK_MONTHS - 1));

  let spouseSalary = 0;
  let mortgage = 0;
  let education = 0;
  let independenceTarget = 0;
  for (const entry of entries) {
    if (entry?.isTransfer) continue;
    const key = String(entry?.date ?? "").slice(0, 7);
    if (key < windowStartMonthKey || key > endMonthKey) continue;
    const amount = Number(entry?.amount);
    if (!Number.isFinite(amount)) continue;
    const category = String(entry?.category ?? "");
    const name = String(entry?.name ?? "");
    if (
      amount > 0 &&
      name.includes(SPOUSE_SALARY_NAME_PATTERN) &&
      (category === "収入/給与" || category === "収入/一時所得")
    ) {
      spouseSalary += amount;
    }
    if (amount < 0 && category.startsWith("住宅/ローン返済")) mortgage += -amount;
    if (amount < 0 && category === "教養・教育/学費") education += -amount;
    // 娘の独立後に3人→2人で減る生活費カテゴリ（旧エンジンの逓減ルール）。
    if (amount < 0 && INDEPENDENCE_REDUCTION_CATEGORIES.some((prefix) => category.startsWith(prefix))) {
      independenceTarget += -amount;
    }
  }
  return {
    windowStartMonthKey,
    windowEndMonthKey: endMonthKey,
    spouseSalaryAnnualYen: spouseSalary,
    mortgageMonthlyYen: Math.round(mortgage / LOOKBACK_MONTHS),
    educationMonthlyYen: Math.round(education / LOOKBACK_MONTHS),
    // 対象カテゴリは独立後に2/3になるため、減額分は月平均の1/3。
    independenceLivingReductionMonthlyYen: Math.round(
      independenceTarget / LOOKBACK_MONTHS / 3,
    ),
  };
}

/**
 * シミュレーションの前提を実績データから組み立てる。
 * @param {object} args
 * @param {object} args.portfolio 正規化済みポートフォリオ（totals を使う）
 * @param {Array} args.incomeRows normalizeIncomeRows の出力（年昇順）
 * @param {Array} args.cashFlow 正規化済み明細
 * @param {Date} [args.now]
 */
export function buildSideFireInputs({ portfolio, incomeRows, cashFlow, now = new Date() }) {
  const startMonthKey = monthKeyOf(now.getFullYear(), now.getMonth() + 1);
  const rows = Array.isArray(incomeRows) ? incomeRows : [];

  const totalAssetsYen = Number(portfolio?.totals?.assetsYen ?? 0);
  const fireAssetsYen = Math.max(0, totalAssetsYen - getUniversityFundYen());

  const latestRow = rows.length ? rows[rows.length - 1] : null;
  const userSalaryAnnualYen = latestRow ? Number(latestRow.net ?? 0) : 0;
  const userSalaryYear = latestRow ? latestRow.year : null;

  const spendingYears = rows
    .filter((row) => row.cashOut != null && row.cashOutMonths >= 12)
    .slice(-SPENDING_BASIS_YEARS);
  const spendingAnnualYen = spendingYears.length
    ? Math.round(
        spendingYears.reduce((sum, row) => sum + row.cashOut, 0) / spendingYears.length,
      )
    : 0;

  const lookback = summarizeLookback(cashFlow, startMonthKey);

  // リスク資産（利回りと税金の対象）とその取得原価（含み益の算出用）。
  const risk = portfolio?.holdings
    ? riskAssetSummary(portfolio.holdings)
    : { totalYen: 0, totalProfitYen: 0 };
  const riskAssetsYen = risk.totalYen;
  const riskCostBasisYen = risk.totalYen - risk.totalProfitYen;

  // FIRE初年度の税・社会保険料の増加分は、前年の世帯年収の15%を
  // 1万円単位に丸めたもの（旧エンジンの自動推計と同じ）。
  const householdAnnualIncomeYen = userSalaryAnnualYen + lookback.spouseSalaryAnnualYen;
  const postFireFirstYearExtraYen =
    Math.round((householdAnnualIncomeYen * FIRST_YEAR_EXTRA_INCOME_RATIO) / 10000) * 10000;

  return {
    startMonthKey,
    userBirthDate: getUserBirthDate(),
    totalAssetsYen,
    fireAssetsYen,
    userSalaryAnnualYen,
    userSalaryYear,
    spouseSalaryAnnualYen: lookback.spouseSalaryAnnualYen,
    spouseSalaryWindow: {
      startMonthKey: lookback.windowStartMonthKey,
      endMonthKey: lookback.windowEndMonthKey,
    },
    spouseWorkEndMonthKey: SPOUSE_WORK_END_MONTH_KEY,
    spendingAnnualYen,
    spendingBasis: spendingYears.map((row) => ({ year: row.year, amount: row.cashOut })),
    mortgageMonthlyYen: lookback.mortgageMonthlyYen,
    educationMonthlyYen: lookback.educationMonthlyYen,
    independenceLivingReductionMonthlyYen: lookback.independenceLivingReductionMonthlyYen,
    mortgagePayoffMonthKey: getMilestoneMonthKey("mortgage-payoff"),
    daughterIndependenceMonthKey: getMilestoneMonthKey("daughter-independence"),
    riskAssetsYen,
    riskCostBasisYen,
    taxRateOnGains: TAX_RATE_ON_GAINS,
    postFireExtraMonthlyYen: POST_FIRE_EXTRA_MONTHLY_YEN,
    postFireFirstYearExtraYen,
    retirementLumpSumYen: RETIREMENT_LUMP_SUM_YEN,
    monthlyInvestmentSelfYen: getMonthlyInvestmentSelfYen(),
    monthlyInvestmentSpouseYen:
      getMonthlyInvestmentHouseholdYen() - getMonthlyInvestmentSelfYen(),
  };
}

// ---- 月次シミュレーション ----

function monthlyIncomeParts(inputs, monthKey, graduationMonthKey, sideAnnualIncomeYen, graduationAgeYears) {
  const ageMonths = ageMonthsAt(inputs.userBirthDate, monthKey);
  const parts = { userSalary: 0, spouseSalary: 0, side: 0, pension: 0 };
  if (monthKey < graduationMonthKey) {
    parts.userSalary = inputs.userSalaryAnnualYen / 12;
    if (monthKey <= inputs.spouseWorkEndMonthKey) {
      parts.spouseSalary = inputs.spouseSalaryAnnualYen / 12;
    }
  } else {
    if (ageMonths < SIDE_INCOME_END_AGE * 12) parts.side = sideAnnualIncomeYen / 12;
    // 年金は現行ロジック（fire/pension.js）を流用。受給は卒業後・60歳から。
    if (ageMonths >= 60 * 12) {
      parts.pension = calculateMonthlyPension(Math.floor(ageMonths / 12), graduationAgeYears);
    }
  }
  return parts;
}

/**
 * その月の支出。住宅ローンは契約額で固定し、それ以外には支出の安全余裕と
 * 物価上昇を掛ける。卒業後は追加支出（月額）と初年度の税・社会保険料の
 * 増加分（12か月）が乗る。ローン完済・娘の独立で該当分が落ちる。
 */
function monthlySpendingParts(
  inputs,
  monthKey,
  graduationMonthKey,
  { inflationRate, spendingSafetyMarginRate },
) {
  const elapsedMonths = Math.max(0, monthsBetween(inputs.startMonthKey, monthKey));
  const inflationFactor = Math.pow(1 + inflationRate, elapsedMonths / 12);
  const baseMonthlyYen = inputs.spendingAnnualYen / 12;
  const mortgageMonthlyYen = inputs.mortgageMonthlyYen || 0;
  const educationMonthlyYen = inputs.educationMonthlyYen || 0;
  const educationActive = !(
    inputs.daughterIndependenceMonthKey && monthKey > inputs.daughterIndependenceMonthKey
  );
  // 独立後は学費が外れ、生活費カテゴリ（食費・通信費・衣服美容・日用品）が
  // 2/3になる分だけ「その他」が減る。
  const otherMonthlyYen = Math.max(
    0,
    baseMonthlyYen -
      mortgageMonthlyYen -
      educationMonthlyYen -
      (educationActive ? 0 : inputs.independenceLivingReductionMonthlyYen || 0),
  );
  // 変動費＝通常の生活費（安全余裕と物価上昇を適用）。
  const living =
    (otherMonthlyYen + (educationActive ? educationMonthlyYen : 0)) *
    (1 + spendingSafetyMarginRate) *
    inflationFactor;
  const mortgageActive = !(
    inputs.mortgagePayoffMonthKey && monthKey > inputs.mortgagePayoffMonthKey
  );
  // 固定費＝住宅ローン＋FIRE後の追加支出。特別＝FIRE初年度の追加支出。
  let fixed = mortgageActive ? mortgageMonthlyYen : 0;
  let special = 0;
  if (monthKey >= graduationMonthKey) {
    fixed += (inputs.postFireExtraMonthlyYen || 0) * inflationFactor;
    if (monthsBetween(graduationMonthKey, monthKey) < 12) {
      special = ((inputs.postFireFirstYearExtraYen || 0) / 12) * inflationFactor;
    }
  }
  return { living, fixed, special };
}

/**
 * 卒業月を固定した月次シミュレーション。100歳の月まで回し、
 * 残高が負になった月を枯渇月として返す（なければ null）。
 * yearly は開始時点と各誕生月の残高（年齢はその月の月末時点）。
 */
export function simulateSideFirePlan(inputs, options) {
  const {
    graduationMonthKey,
    sideAnnualIncomeYen,
    annualReturnRate,
    inflationRate = DEFAULT_INFLATION_RATE,
    spendingSafetyMarginRate = DEFAULT_SPENDING_SAFETY_MARGIN_RATE,
    startMonthKey = inputs.startMonthKey,
    startAssetsYen = inputs.fireAssetsYen,
    startRiskAssetsYen = null,
    recordMonthly = false,
    recordYearlyFlow = false,
  } = options;
  const graduationAgeYears = Math.floor(
    ageMonthsAt(inputs.userBirthDate, graduationMonthKey) / 12,
  );
  const monthlyRate = Math.pow(1 + annualReturnRate, 1 / 12) - 1;
  const endMonthKey = monthKeyAtAge(
    inputs.userBirthDate,
    startMonthKey,
    SIMULATION_END_AGE * 12,
  );

  // 資産を現金とリスク資産に分けて持つ。利回りはリスク資産にだけ付き、
  // 不足分は現金→リスク資産の順に取り崩し、リスク資産の取り崩しでは
  // 含み益の部分にだけ税金が掛かる。
  const riskRatio =
    inputs.riskAssetsYen == null
      ? 1
      : inputs.totalAssetsYen > 0
        ? Math.min(1, Math.max(0, inputs.riskAssetsYen / inputs.totalAssetsYen))
        : 0;
  let riskYen =
    startRiskAssetsYen != null
      ? Math.min(startAssetsYen, Math.max(0, startRiskAssetsYen))
      : startAssetsYen * riskRatio;
  let cashYen = startAssetsYen - riskYen;
  const costRatio = inputs.riskAssetsYen
    ? (inputs.riskCostBasisYen ?? inputs.riskAssetsYen) / inputs.riskAssetsYen
    : 1;
  let costBasisYen = riskYen * costRatio;
  const taxRate = inputs.taxRateOnGains ?? TAX_RATE_ON_GAINS;

  let monthKey = startMonthKey;
  let depletedMonthKey = null;
  let assetsAtGraduationYen = graduationMonthKey <= startMonthKey ? startAssetsYen : null;
  const totalAssets = () => cashYen + riskYen;
  const yearly = [
    {
      monthKey: startMonthKey,
      age: ageMonthsAt(inputs.userBirthDate, startMonthKey) / 12,
      assetsYen: Math.round(totalAssets()),
    },
  ];
  const monthly = recordMonthly
    ? [{ monthKey: startMonthKey, assetsYen: Math.round(totalAssets()) }]
    : null;
  // 年ごとの収支内訳（年齢の年単位で集計）。グラフと表で使う。
  const flowByAge = recordYearlyFlow ? new Map() : null;
  const flowBucketFor = (age) => {
    if (!flowByAge.has(age)) {
      flowByAge.set(age, {
        age,
        userSalary: 0,
        spouseSalary: 0,
        side: 0,
        pension: 0,
        fixed: 0,
        living: 0,
        special: 0,
        tax: 0,
        withdrawal: 0,
        surplus: 0,
      });
    }
    return flowByAge.get(age);
  };

  while (monthKey <= endMonthKey) {
    if (monthKey === graduationMonthKey) {
      // 卒業時点の資産は退職金の入金前に記録し、退職金は現金へ加える。
      assetsAtGraduationYen = totalAssets();
      cashYen += inputs.retirementLumpSumYen || 0;
    }
    const incomeParts = monthlyIncomeParts(
      inputs,
      monthKey,
      graduationMonthKey,
      sideAnnualIncomeYen,
      graduationAgeYears,
    );
    const spendingParts = monthlySpendingParts(inputs, monthKey, graduationMonthKey, {
      inflationRate,
      spendingSafetyMarginRate,
    });
    const incomeTotal =
      incomeParts.userSalary + incomeParts.spouseSalary + incomeParts.side + incomeParts.pension;
    const spendingTotal = spendingParts.living + spendingParts.fixed + spendingParts.special;
    const flowYen = incomeTotal - spendingTotal;
    let taxPaidYen = 0;
    let shortfall = false;
    if (flowYen >= 0) {
      cashYen += flowYen;
      if (monthKey < graduationMonthKey) {
        // 勤務中は余剰を毎月の投資額までリスク資産へ回す（旧エンジンと同じ）。
        const monthlyInvestmentYen =
          (inputs.monthlyInvestmentSelfYen || 0) +
          (monthKey <= inputs.spouseWorkEndMonthKey
            ? inputs.monthlyInvestmentSpouseYen || 0
            : 0);
        const investedYen = Math.min(monthlyInvestmentYen, cashYen);
        cashYen -= investedYen;
        riskYen += investedYen;
        costBasisYen += investedYen;
      }
    } else {
      let neededYen = -flowYen;
      const fromCashYen = Math.min(cashYen, neededYen);
      cashYen -= fromCashYen;
      neededYen -= fromCashYen;
      if (neededYen > 0) {
        const gainRatio =
          riskYen > 0 ? Math.min(1, Math.max(0, (riskYen - costBasisYen) / riskYen)) : 0;
        const taxFactor = gainRatio * taxRate;
        const netYen = Math.min(neededYen, riskYen * (1 - taxFactor));
        const grossYen = taxFactor >= 1 ? netYen : netYen / (1 - taxFactor);
        taxPaidYen = grossYen - netYen;
        riskYen = Math.max(0, riskYen - grossYen);
        costBasisYen = Math.max(0, costBasisYen - grossYen * (1 - gainRatio));
        neededYen -= netYen;
        if (neededYen > 0) shortfall = true;
      }
    }
    if (flowByAge) {
      const bucket = flowBucketFor(Math.floor(ageMonthsAt(inputs.userBirthDate, monthKey) / 12));
      bucket.userSalary += incomeParts.userSalary;
      bucket.spouseSalary += incomeParts.spouseSalary;
      bucket.side += incomeParts.side;
      bucket.pension += incomeParts.pension;
      bucket.fixed += spendingParts.fixed;
      bucket.living += spendingParts.living;
      bucket.special += spendingParts.special;
      bucket.tax += taxPaidYen;
      const netYen = incomeTotal - spendingTotal - taxPaidYen;
      if (netYen >= 0) bucket.surplus += netYen;
      else bucket.withdrawal += -netYen;
    }
    riskYen *= 1 + monthlyRate;
    const nextMonthKey = addMonthsToKey(monthKey, 1);
    if (flowByAge) {
      // 年齢の年が切り替わる月で、その年の終わりの残高を確定する。
      const ageNow = Math.floor(ageMonthsAt(inputs.userBirthDate, monthKey) / 12);
      const ageNext = Math.floor(ageMonthsAt(inputs.userBirthDate, nextMonthKey) / 12);
      if (ageNext !== ageNow) flowBucketFor(ageNow).assetsEndYen = totalAssets();
    }
    if (shortfall) {
      depletedMonthKey = nextMonthKey;
      break;
    }
    // この月の月末で満年齢が切り替わるなら、翌月頭＝その年齢の開始時点の
    // 残高として記録する。
    const ageMonths = ageMonthsAt(inputs.userBirthDate, monthKey);
    if (ageMonths % 12 === 0 && nextMonthKey <= endMonthKey) {
      yearly.push({
        monthKey: nextMonthKey,
        age: ageMonths / 12,
        assetsYen: Math.round(totalAssets()),
      });
    }
    if (monthly && nextMonthKey <= endMonthKey) {
      monthly.push({ monthKey: nextMonthKey, assetsYen: Math.round(totalAssets()) });
    }
    monthKey = nextMonthKey;
  }

  // 年ごとの収支に、その年の終わりの資産残高を付ける（確定していない
  // 最後の年は最終残高で代用する）。
  const yearlyFlow = flowByAge
    ? [...flowByAge.values()]
        .sort((a, b) => a.age - b.age)
        .map((bucket) => {
          const rounded = { age: bucket.age };
          for (const key of [
            "userSalary",
            "spouseSalary",
            "side",
            "pension",
            "fixed",
            "living",
            "special",
            "tax",
            "withdrawal",
            "surplus",
          ]) {
            rounded[key] = Math.round(bucket[key]);
          }
          rounded.assetsYen =
            bucket.assetsEndYen != null
              ? Math.round(bucket.assetsEndYen)
              : Math.round(totalAssets());
          return rounded;
        })
    : null;

  return {
    depletedMonthKey,
    depletedAge: depletedMonthKey
      ? ageLabelOf(ageMonthsAt(inputs.userBirthDate, depletedMonthKey))
      : null,
    assetsAtGraduationYen:
      assetsAtGraduationYen === null ? null : Math.round(assetsAtGraduationYen),
    finalAssetsYen: Math.round(totalAssets()),
    yearly,
    monthly,
    yearlyFlow,
  };
}

function survives(
  inputs,
  graduationMonthKey,
  sideAnnualIncomeYen,
  annualReturnRate,
  startAssetsYen,
  startMonthKey,
  safety = {},
) {
  return (
    simulateSideFirePlan(inputs, {
      graduationMonthKey,
      sideAnnualIncomeYen,
      annualReturnRate,
      startAssetsYen,
      startMonthKey,
      ...safety,
    }).depletedMonthKey === null
  );
}

// 卒業を遅らせるほど条件は良くなる（給与＞サイド収入＋年金のため単調）。
// 100歳まで持つ最も早い卒業月を二分探索で求める。65歳卒業でも
// 持たなければ null。startAssetsYen は開始時点の資産（既定はFIRE対象資産）。
export function findEarliestGraduationMonthKey(
  inputs,
  sideAnnualIncomeYen,
  annualReturnRate,
  startAssetsYen = inputs.fireAssetsYen,
  safety = {},
) {
  const startMonthKey = inputs.startMonthKey;
  const lastMonthKey = monthKeyAtAge(
    inputs.userBirthDate,
    startMonthKey,
    GRADUATION_SEARCH_END_AGE * 12,
  );
  const totalMonths = monthsBetween(startMonthKey, lastMonthKey);
  if (!survives(inputs, lastMonthKey, sideAnnualIncomeYen, annualReturnRate, startAssetsYen, undefined, safety)) {
    return null;
  }
  let low = 0;
  let high = totalMonths;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (
      survives(
        inputs,
        addMonthsToKey(startMonthKey, mid),
        sideAnnualIncomeYen,
        annualReturnRate,
        startAssetsYen,
        undefined,
        safety,
      )
    ) {
      high = mid;
    } else {
      low = mid + 1;
    }
  }
  return addMonthsToKey(startMonthKey, low);
}

// 勤務フェーズだけを回し、指定した月の開始時点の資産額を返す。
export function projectAssetsAtMonth(
  inputs,
  { monthKey, annualReturnRate, startAssetsYen = inputs.fireAssetsYen, ...safety },
) {
  return simulateSideFirePlan(inputs, {
    graduationMonthKey: monthKey,
    sideAnnualIncomeYen: 0,
    annualReturnRate,
    startAssetsYen,
    ...safety,
  }).assetsAtGraduationYen;
}

// 50歳時点で卒業するために、その時点で必要な資産額。
// 2億円でも持たなければ null。
function findRequiredAssetsAtFifty(inputs, fiftyMonthKey, sideAnnualIncomeYen, annualReturnRate, safety) {
  const survivesWith = (assetsYen) =>
    survives(inputs, fiftyMonthKey, sideAnnualIncomeYen, annualReturnRate, assetsYen, fiftyMonthKey, safety);
  let high = 1;
  while (!survivesWith(high) && high < 200000000) high *= 2;
  if (!survivesWith(high)) return null;
  let low = 0;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (survivesWith(mid)) high = mid;
    else low = mid + 1;
  }
  return low;
}

/**
 * 1シナリオ分の結果。卒業時期の探索と、50歳卒業プランの
 * 判定・必要資産・資産推移をまとめて返す。
 */
export function buildSideFireScenario(
  inputs,
  { sideAnnualIncomeYen, annualReturnRate, recordYearlyFlow = false, ...safety },
) {
  const fiftyMonthKey = monthKeyAtAge(inputs.userBirthDate, inputs.startMonthKey, 50 * 12);
  const atFiftyPlan = simulateSideFirePlan(inputs, {
    graduationMonthKey: fiftyMonthKey,
    sideAnnualIncomeYen,
    annualReturnRate,
    ...safety,
  });
  const requiredAssetsYen = findRequiredAssetsAtFifty(
    inputs,
    fiftyMonthKey,
    sideAnnualIncomeYen,
    annualReturnRate,
    safety,
  );
  const projectedAssetsYen = atFiftyPlan.assetsAtGraduationYen;
  const earliestMonthKey = findEarliestGraduationMonthKey(
    inputs,
    sideAnnualIncomeYen,
    annualReturnRate,
    inputs.fireAssetsYen,
    safety,
  );
  // 年ごとの収支は「100歳まで持つ最も早い卒業」のプランで作る。
  // どの年齢でも持たない場合は、探索上限の65歳卒業プランで代用する。
  const flowMonthKey =
    earliestMonthKey ??
    monthKeyAtAge(inputs.userBirthDate, inputs.startMonthKey, GRADUATION_SEARCH_END_AGE * 12);
  const flowPlan = recordYearlyFlow
    ? simulateSideFirePlan(inputs, {
        graduationMonthKey: flowMonthKey,
        sideAnnualIncomeYen,
        annualReturnRate,
        recordYearlyFlow,
        ...safety,
      })
    : null;
  return {
    annualIncomeYen: sideAnnualIncomeYen,
    earliestGraduation: earliestMonthKey
      ? {
          monthKey: earliestMonthKey,
          ...ageLabelOf(ageMonthsAt(inputs.userBirthDate, earliestMonthKey)),
        }
      : null,
    atFifty: {
      survives: atFiftyPlan.depletedMonthKey === null,
      depletionAge: atFiftyPlan.depletedAge,
      projectedAssetsYen,
      requiredAssetsYen,
      coverageRate:
        requiredAssetsYen && projectedAssetsYen !== null
          ? projectedAssetsYen / requiredAssetsYen
          : null,
    },
    trajectory: atFiftyPlan.yearly,
    yearlyFlow: flowPlan ? flowPlan.yearlyFlow : null,
    flowGraduation: {
      monthKey: flowMonthKey,
      ...ageLabelOf(ageMonthsAt(inputs.userBirthDate, flowMonthKey)),
      viable: earliestMonthKey !== null,
    },
  };
}

export function buildSideFireScenarios(inputs, { annualReturnRate, ...safety }) {
  return SIDE_FIRE_SCENARIO_INCOMES_YEN.map((sideAnnualIncomeYen) =>
    buildSideFireScenario(inputs, { sideAnnualIncomeYen, annualReturnRate, ...safety }),
  );
}

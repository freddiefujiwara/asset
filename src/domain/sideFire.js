import { calculateMonthlyPension } from "./fire/pension";
import {
  getMilestoneMonthKey,
  getUniversityFundYen,
  getUserBirthDate,
} from "./familyConfig";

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
// 妻の給与の識別（mfcf の明細名）。前提パネルに算出額と期間を表示し、
// 転職などで途切れたら気付けるようにする。
export const SPOUSE_SALARY_NAME_PATTERN = "イオンリテ";

const SPENDING_BASIS_YEARS = 3;
const LOOKBACK_MONTHS = 12;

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
  };
  if (latestMonthKey === null) return empty;
  const endMonthKey =
    latestMonthKey >= startMonthKey ? addMonthsToKey(startMonthKey, -1) : latestMonthKey;
  const windowStartMonthKey = addMonthsToKey(endMonthKey, -(LOOKBACK_MONTHS - 1));

  let spouseSalary = 0;
  let mortgage = 0;
  let education = 0;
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
  }
  return {
    windowStartMonthKey,
    windowEndMonthKey: endMonthKey,
    spouseSalaryAnnualYen: spouseSalary,
    mortgageMonthlyYen: Math.round(mortgage / LOOKBACK_MONTHS),
    educationMonthlyYen: Math.round(education / LOOKBACK_MONTHS),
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

  return {
    startMonthKey,
    userBirthDate: getUserBirthDate(),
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
    mortgagePayoffMonthKey: getMilestoneMonthKey("mortgage-payoff"),
    daughterIndependenceMonthKey: getMilestoneMonthKey("daughter-independence"),
  };
}

// ---- 月次シミュレーション ----

function monthlyNetFlowYen(inputs, monthKey, graduationMonthKey, sideAnnualIncomeYen, graduationAgeYears) {
  const ageMonths = ageMonthsAt(inputs.userBirthDate, monthKey);
  let incomeYen = 0;
  if (monthKey < graduationMonthKey) {
    incomeYen += inputs.userSalaryAnnualYen / 12;
    if (monthKey <= inputs.spouseWorkEndMonthKey) {
      incomeYen += inputs.spouseSalaryAnnualYen / 12;
    }
  } else {
    if (ageMonths < SIDE_INCOME_END_AGE * 12) incomeYen += sideAnnualIncomeYen / 12;
    // 年金は現行ロジック（fire/pension.js）を流用。受給は卒業後・60歳から。
    if (ageMonths >= 60 * 12) {
      incomeYen += calculateMonthlyPension(Math.floor(ageMonths / 12), graduationAgeYears);
    }
  }
  let spendingYen = inputs.spendingAnnualYen / 12;
  if (inputs.mortgagePayoffMonthKey && monthKey > inputs.mortgagePayoffMonthKey) {
    spendingYen -= inputs.mortgageMonthlyYen;
  }
  if (inputs.daughterIndependenceMonthKey && monthKey > inputs.daughterIndependenceMonthKey) {
    spendingYen -= inputs.educationMonthlyYen;
  }
  return incomeYen - spendingYen;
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
    startMonthKey = inputs.startMonthKey,
    startAssetsYen = inputs.fireAssetsYen,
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

  let assetsYen = startAssetsYen;
  let monthKey = startMonthKey;
  let depletedMonthKey = null;
  let assetsAtGraduationYen = graduationMonthKey <= startMonthKey ? startAssetsYen : null;
  const yearly = [
    {
      monthKey: startMonthKey,
      age: ageMonthsAt(inputs.userBirthDate, startMonthKey) / 12,
      assetsYen: Math.round(assetsYen),
    },
  ];

  while (monthKey <= endMonthKey) {
    if (monthKey === graduationMonthKey) assetsAtGraduationYen = assetsYen;
    assetsYen += monthlyNetFlowYen(
      inputs,
      monthKey,
      graduationMonthKey,
      sideAnnualIncomeYen,
      graduationAgeYears,
    );
    assetsYen *= 1 + monthlyRate;
    const nextMonthKey = addMonthsToKey(monthKey, 1);
    if (assetsYen < 0) {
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
        assetsYen: Math.round(assetsYen),
      });
    }
    monthKey = nextMonthKey;
  }

  return {
    depletedMonthKey,
    depletedAge: depletedMonthKey
      ? ageLabelOf(ageMonthsAt(inputs.userBirthDate, depletedMonthKey))
      : null,
    assetsAtGraduationYen:
      assetsAtGraduationYen === null ? null : Math.round(assetsAtGraduationYen),
    finalAssetsYen: Math.round(assetsYen),
    yearly,
  };
}

function survives(inputs, graduationMonthKey, sideAnnualIncomeYen, annualReturnRate, startAssetsYen, startMonthKey) {
  return (
    simulateSideFirePlan(inputs, {
      graduationMonthKey,
      sideAnnualIncomeYen,
      annualReturnRate,
      startAssetsYen,
      startMonthKey,
    }).depletedMonthKey === null
  );
}

// 卒業を遅らせるほど条件は良くなる（給与＞サイド収入＋年金のため単調）。
// 100歳まで持つ最も早い卒業月を二分探索で求める。65歳卒業でも
// 持たなければ null。
function findEarliestGraduationMonthKey(inputs, sideAnnualIncomeYen, annualReturnRate) {
  const startMonthKey = inputs.startMonthKey;
  const lastMonthKey = monthKeyAtAge(
    inputs.userBirthDate,
    startMonthKey,
    GRADUATION_SEARCH_END_AGE * 12,
  );
  const totalMonths = monthsBetween(startMonthKey, lastMonthKey);
  if (!survives(inputs, lastMonthKey, sideAnnualIncomeYen, annualReturnRate)) return null;
  let low = 0;
  let high = totalMonths;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (survives(inputs, addMonthsToKey(startMonthKey, mid), sideAnnualIncomeYen, annualReturnRate)) {
      high = mid;
    } else {
      low = mid + 1;
    }
  }
  return addMonthsToKey(startMonthKey, low);
}

// 50歳時点で卒業するために、その時点で必要な資産額。
// 2億円でも持たなければ null。
function findRequiredAssetsAtFifty(inputs, fiftyMonthKey, sideAnnualIncomeYen, annualReturnRate) {
  const survivesWith = (assetsYen) =>
    survives(inputs, fiftyMonthKey, sideAnnualIncomeYen, annualReturnRate, assetsYen, fiftyMonthKey);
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
export function buildSideFireScenario(inputs, { sideAnnualIncomeYen, annualReturnRate }) {
  const fiftyMonthKey = monthKeyAtAge(inputs.userBirthDate, inputs.startMonthKey, 50 * 12);
  const atFiftyPlan = simulateSideFirePlan(inputs, {
    graduationMonthKey: fiftyMonthKey,
    sideAnnualIncomeYen,
    annualReturnRate,
  });
  const requiredAssetsYen = findRequiredAssetsAtFifty(
    inputs,
    fiftyMonthKey,
    sideAnnualIncomeYen,
    annualReturnRate,
  );
  const projectedAssetsYen = atFiftyPlan.assetsAtGraduationYen;
  const earliestMonthKey = findEarliestGraduationMonthKey(
    inputs,
    sideAnnualIncomeYen,
    annualReturnRate,
  );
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
  };
}

export function buildSideFireScenarios(inputs, { annualReturnRate }) {
  return SIDE_FIRE_SCENARIO_INCOMES_YEN.map((sideAnnualIncomeYen) =>
    buildSideFireScenario(inputs, { sideAnnualIncomeYen, annualReturnRate }),
  );
}

// 直近12か月の収支サマリ（キャッシュフロー画面のJSON出力用）。
// 旧FIREエンジンから切り出した、エンジン本体に依存しない集計だけを残す。
import { getExpenseType } from "./classifiers";
const TWELVE_MONTH_LOOKBACK_COUNT = 12;

/**
 * Return month keys for past months.
 */
function getPastMonths(now, count) {
  const months = [];
  for (let i = 1; i <= count; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  return months;
}

/**
 * Loop past lookback rows and run callback.
 */
function processLookbackCashFlow(cashFlow, callback) {
  const now = new Date();
  const targetMonths = getPastMonths(now, TWELVE_MONTH_LOOKBACK_COUNT);
  const monthSet = new Set(targetMonths);

  cashFlow.forEach((item) => {
    if (item.isTransfer) return;
    const month = item.date?.substring(0, 7) || "";
    if (!monthSet.has(month)) return;
    callback(item);
  });
}

/**
 * Estimate monthly basic expenses from cash flow.
 * Returns a breakdown by category and excludes special expenses.
 * Also excludes "Cash" and "Card" related categories as requested.
 */
export function estimateMonthlyExpenses(cashFlow) {
  const divisor = TWELVE_MONTH_LOOKBACK_COUNT;
  const breakdownMap = {};
  let totalNormalExpense = 0;
  let totalSpecialExpense = 0;
  let totalFixedExpense = 0;
  let totalVariableExpense = 0;

  processLookbackCashFlow(cashFlow, (item) => {
    if (item.amount >= 0) return;

    const absAmount = Math.abs(item.amount);
    const category = item.category || "未分類";
    const type = getExpenseType(item);

    if (type === "exclude") {
      if (category.startsWith("特別な支出")) {
        totalSpecialExpense += absAmount;
      }
      return;
    }

    if (type === "fixed") {
      totalFixedExpense += absAmount;
    } else {
      // exclude は上で return 済みのため、ここに残るのは variable のみ
      totalVariableExpense += absAmount;
    }

    totalNormalExpense += absAmount;
    const largeCat = category.split("/")[0];
    breakdownMap[largeCat] = (breakdownMap[largeCat] || 0) + absAmount;
  });

  const breakdown = Object.entries(breakdownMap)
    .map(([name, total]) => ({
      name,
      amount: Math.round(total / divisor),
    }))
    .sort((a, b) => b.amount - a.amount);

  return {
    total: Math.round(totalNormalExpense / divisor),
    breakdown,
    averageSpecial: Math.round(totalSpecialExpense / divisor),
    averageFixed: Math.round(totalFixedExpense / divisor),
    averageVariable: Math.round(totalVariableExpense / divisor),
    monthCount: divisor,
  };
}

/**
 * Estimate monthly average income from cash flow (previous 12 months, excluding current month).
 */
export function estimateMonthlyIncome(cashFlow) {
  const divisor = TWELVE_MONTH_LOOKBACK_COUNT;
  let totalIncome = 0;

  processLookbackCashFlow(cashFlow, (item) => {
    if (item.amount <= 0) return;
    totalIncome += item.amount;
  });

  return Math.round(totalIncome / divisor);
}

/**
 * Estimate income split by regular (給与等) and bonus (賞与/ボーナス) from cash flow.
 * - regularMonthly: average monthly regular income
 * - bonusAnnual: total annualized bonus estimated from the target window
 */
export function estimateIncomeSplit(cashFlow) {
  const divisor = TWELVE_MONTH_LOOKBACK_COUNT;
  let totalRegularIncome = 0;
  const regularBreakdownMap = {};
  const monthlyTotals = {}; // { 'YYYY-MM': { totalIncome: 0, bonusSum: 0 } }

  processLookbackCashFlow(cashFlow, (item) => {
    if (item.amount <= 0) return;

    const category = item.category || "未分類";
    if (!category.startsWith("収入/")) return;

    /* v8 ignore next -- processLookbackCashFlow only passes dated items in the lookback window */
    const month = item.date?.substring(0, 7) || "unknown";
    if (!monthlyTotals[month]) {
      monthlyTotals[month] = { totalIncome: 0, bonusSum: 0 };
    }
    monthlyTotals[month].totalIncome += item.amount;

    if (category === "収入/給与") {
      totalRegularIncome += item.amount;
      regularBreakdownMap[category] = (regularBreakdownMap[category] || 0) + item.amount;
    } else if (category === "収入/一時所得") {
      monthlyTotals[month].bonusSum += item.amount;
    }
  });

  // Find peak month by total income
  let peakMonth = null;
  let maxTotalIncome = -1;
  Object.entries(monthlyTotals).forEach(([month, data]) => {
    if (data.totalIncome > maxTotalIncome) {
      maxTotalIncome = data.totalIncome;
      peakMonth = month;
    }
  });

  const bonusAnnual = peakMonth ? (monthlyTotals[peakMonth].bonusSum * 2) : 0;
  const regularMonthly = Math.round(totalRegularIncome / divisor);

  const regularBreakdown = Object.entries(regularBreakdownMap).map(([name, total]) => ({
    name,
    amount: Math.round(total / divisor),
  }));
  /* v8 ignore next -- regularBreakdownMap のキーは「収入/給与」のみで要素は最大1件のため、比較関数は実行されない */
  regularBreakdown.sort((a, b) => b.amount - a.amount);

  const bonusBreakdown = peakMonth && monthlyTotals[peakMonth].bonusSum > 0
    ? [{
        name: `収入/一時所得 (${peakMonth}ピーク x2)`,
        amount: bonusAnnual,
      }]
    : [];

  return {
    regularMonthly,
    bonusAnnual,
    monthlyTotal: regularMonthly + bonusAnnual / 12,
    regularBreakdown,
    bonusBreakdown,
    monthCount: divisor,
  };
}

/**
 * Aggregate past 12 months summary (excluding current month) for copying and simulation.
 */
export function getPast12MonthSummary(cashFlow) {
  const expenses = estimateMonthlyExpenses(cashFlow);
  const income = estimateIncomeSplit(cashFlow);

  return {
    monthlyLivingExpenses: {
      average: expenses.total,
      breakdown: expenses.breakdown,
      averageSpecial: expenses.averageSpecial,
    },
    monthlyRegularIncome: {
      average: income.regularMonthly,
      breakdown: income.regularBreakdown,
    },
    annualBonus: {
      average: income.bonusAnnual,
      breakdown: income.bonusBreakdown,
    },
    avgFixedMonthly: expenses.averageFixed,
    avgVariableMonthly: expenses.averageVariable,
    monthCount: expenses.monthCount,
  };
}

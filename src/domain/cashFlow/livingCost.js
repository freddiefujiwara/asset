import { formatMonthKey, shiftMonthKey } from "../monthKey";
import { getExpenseType } from "./classifiers";
import { getMonthKey } from "./shared";

// 生活費まわりの判定ロジック。もとはホーム画面のカード用だったが、
// ホーム廃止後は収支画面の要確認リスト（review.js）が使う。
export const CARD_STATUS = { OK: "ok", ATTENTION: "attention" };

/** 生活費が12か月平均の何倍を超えたら要確認とするか。 */
export const LIVING_COST_ATTENTION_RATE = 1.1;

function livingCostOfMonth(cashFlow, monthKey) {
  let total = 0;
  const byLargeCategory = {};
  (cashFlow ?? []).forEach((item) => {
    if (getMonthKey(item) !== monthKey) return;
    if (item.isTransfer || Number(item.amount) >= 0) return;
    // 生活費 = 固定費 + 変動費。特別な支出・カード引き落とし等は
    // 既存分類（getExpenseType）の "exclude" として常に除く。
    if (getExpenseType(item) === "exclude") return;
    const absAmount = Math.abs(Number(item.amount));
    total += absAmount;
    const largeCategory = String(item.category ?? "未分類").split("/")[0] || "未分類";
    byLargeCategory[largeCategory] = (byLargeCategory[largeCategory] ?? 0) + absAmount;
  });
  return { total, byLargeCategory };
}

/**
 * 明細がある月は明細から、無い月はサーバー集計（mfcfMonthlyLiving）
 * から、その月の生活費を返す。初期取得は明細が直近分しかないため、
 * 12か月平均の残りは集計でまかなう。
 */
export function livingCostOfMonthWithMonthly(cashFlow, monthKey, monthlyLiving = []) {
  const rows = cashFlow ?? [];
  if (rows.some((item) => getMonthKey(item) === monthKey)) {
    return livingCostOfMonth(rows, monthKey);
  }
  const aggregate = (monthlyLiving ?? []).find((entry) => entry?.month === monthKey);
  if (!aggregate) {
    return livingCostOfMonth(cashFlow, monthKey);
  }
  const byLargeCategory = { ...(aggregate.byCategory ?? {}) };
  const total = Object.values(byLargeCategory).reduce(
    (sum, value) => sum + (Number(value) || 0),
    0,
  );
  return { total, byLargeCategory };
}

/**
 * 先月分と直近12か月の集計（当月除く）。明細とサーバー集計の
 * 選択ルールを要確認リストの判定と揃える。
 */
export function summarizeLivingCostWindow(cashFlow, now, monthlyLiving) {
  const currentMonth = formatMonthKey(now);
  const lastMonth = shiftMonthKey(currentMonth, -1);
  const last = livingCostOfMonthWithMonthly(cashFlow, lastMonth, monthlyLiving);

  let windowTotal = 0;
  const windowByCategory = {};
  for (let i = 1; i <= 12; i++) {
    const monthResult =
      i === 1
        ? last
        : livingCostOfMonthWithMonthly(cashFlow, shiftMonthKey(currentMonth, -i), monthlyLiving);
    windowTotal += monthResult.total;
    Object.entries(monthResult.byLargeCategory).forEach(([label, value]) => {
      windowByCategory[label] = (windowByCategory[label] ?? 0) + value;
    });
  }
  return { lastMonth, last, average: windowTotal / 12, windowByCategory };
}

/**
 * 生活費カード相当の集計: 先月の生活費 vs 直近12か月平均（当月除く）。
 * 平均の窓と割り方は FIRE画面の12か月集計（getPast12MonthSummary）と同じ。
 */
export function buildLivingCostCard(cashFlow, now = new Date(), monthlyLiving = []) {
  const { lastMonth, last, average, windowByCategory } =
    summarizeLivingCostWindow(cashFlow, now, monthlyLiving);

  const labels = new Set([...Object.keys(windowByCategory), ...Object.keys(last.byLargeCategory)]);
  const topCategories = Array.from(labels)
    .map((label) => {
      const lastMonthYen = last.byLargeCategory[label] ?? 0;
      /* v8 ignore next -- labels are the union of both maps and the window includes the last month */
      const averageYen = (windowByCategory[label] ?? 0) / 12;
      return {
        label,
        lastMonthYen,
        averageYen: Math.round(averageYen),
        excessYen: Math.round(lastMonthYen - averageYen),
      };
    })
    .filter((category) => category.excessYen > 0)
    .sort((a, b) => b.excessYen - a.excessYen)
    .slice(0, 3);

  const status =
    average > 0 && last.total > average * LIVING_COST_ATTENTION_RATE
      ? CARD_STATUS.ATTENTION
      : CARD_STATUS.OK;

  return {
    status,
    lastMonth: { month: lastMonth, amountYen: last.total },
    averageYen: Math.round(average),
    topCategories,
  };
}

/**
 * 特別支出の明細（カテゴリが「特別な支出」で始まる出金）。
 * getExpenseType で "exclude" 扱いとなり、生活費には含まれない。
 */
export function listSpecialExpenses(cashFlow, monthKey) {
  return (cashFlow ?? [])
    .filter(
      (item) =>
        getMonthKey(item) === monthKey &&
        !item.isTransfer &&
        Number(item.amount) < 0 &&
        String(item.category ?? "").startsWith("特別な支出"),
    )
    .map((item) => ({
      date: item.date,
      name: item.name,
      category: item.category,
      amountYen: Math.abs(Number(item.amount)),
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

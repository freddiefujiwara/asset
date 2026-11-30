import { getCategoryParts, getExpenseType, isCashOutEntry, isSpecialExpense } from "./classifiers";
import { getMonthKey } from "./shared";
import { formatMonthKey, listSpecialExpenses } from "../home/cards";

/**
 * キャッシュフロー全面改定（0→1→2）の土台。
 * 0: 「いつも」の姿（直近12か月・当月除くの平均と顔ぶれと年間リズム）
 * 1: 選んだ月と「いつも」の差
 * 2: 掘る操作はビュー側が明細タブへ渡す（ここは材料だけ返す）
 *
 * 窓の決め方は既存の pastAverages と揃える: 月次集計から当月を除いた
 * 直近12か月。支出の定義は isCashOutEntry（年次キャッシュアウトと共通）。
 */

const asRows = (rows) => (Array.isArray(rows) ? rows : []);

/** 1か月あたりのリズム表示に出す大きな支出の件数。 */
export const RHYTHM_ITEMS_PER_MONTH = 2;

/** 固定費の顔ぶれに出す件数の上限（ビュー側の表示上限とは別に、判定材料として全件返す）。 */
const baselineWindowRows = (monthlyData, now) => {
  const currentMonth = formatMonthKey(now);
  return asRows(monthlyData)
    .filter((row) => row && row.month !== currentMonth)
    .slice(-12);
};

/**
 * 「いつも」の姿を作る。
 * @param {Array} cashFlow 正規化済み明細
 * @param {Array} monthlyData aggregateByMonth の結果
 * @param {Date} [now]
 * @returns {{
 *   months: string[],
 *   averages: {income: number, expense: number, net: number, fixed: number, variable: number, special: number},
 *   fixedFaces: Array<{label: string, large: string, small: string, monthlyAvgYen: number, activeMonths: number}>,
 *   variableFaces: Array<{label: string, large: string, small: string, monthlyAvgYen: number, activeMonths: number}>,
 *   specialFaces: Array<{label: string, large: string, small: string, monthlyAvgYen: number, activeMonths: number}>,
 *   incomeFaces: Array<{label: string, large: string, small: string, monthlyAvgYen: number, activeMonths: number}>,
 *   rhythm: Array<{month: string, items: Array<{date: string, name: string, category: string, amountYen: number}>}>,
 * }}
 */
export function buildBaselineProfile(cashFlow, monthlyData, now = new Date()) {
  const windowRows = baselineWindowRows(monthlyData, now);
  const months = windowRows.map((row) => row.month);
  const count = months.length;
  const sum = (key) => windowRows.reduce((acc, row) => acc + (row[key] || 0), 0);
  const averages = {
    income: count ? sum("income") / count : 0,
    expense: count ? sum("expense") / count : 0,
    net: count ? sum("net") / count : 0,
    fixed: count ? sum("fixed") / count : 0,
    variable: count ? sum("variable") / count : 0,
    special: count ? sum("special") / count : 0,
  };

  const monthSet = new Set(months);
  // 顔ぶれは P/L の4区分（収入・固定費・変動費・特別な支出）ごとに、
  // 中カテゴリ単位で月平均を集める。定義は月次集計（aggregateByMonth）と共通。
  const faceMaps = { income: new Map(), fixed: new Map(), variable: new Map(), special: new Map() };
  const addFace = (map, item, month, amountYen) => {
    const { large, small } = getCategoryParts(item);
    const label = small ? `${large}/${small}` : large;
    const face = map.get(label) ?? { label, large, small, totalYen: 0, activeMonths: new Set() };
    face.totalYen += amountYen;
    face.activeMonths.add(month);
    map.set(label, face);
  };
  const rhythmMap = new Map(months.map((month) => [month, []]));
  asRows(cashFlow).forEach((item) => {
    const month = getMonthKey(item);
    if (!month || !monthSet.has(month)) return;
    if (item.isTransfer) return;
    const amount = Number(item.amount ?? 0);
    if (amount > 0) {
      addFace(faceMaps.income, item, month, amount);
      return;
    }
    if (!isCashOutEntry(item)) return;
    const amountYen = Math.abs(amount);
    // cash-out な明細の区分は special / fixed / variable のいずれかになる
    // （exclude は isCashOutEntry の時点で落ちている）。
    const type = isSpecialExpense(item) ? "special" : getExpenseType(item);
    addFace(faceMaps[type], item, month, amountYen);
    rhythmMap.get(month).push({
      date: item.date,
      name: item.name,
      category: item.category,
      amountYen,
    });
  });

  const toFaces = (map) =>
    [...map.values()]
      .map((face) => ({
        label: face.label,
        large: face.large,
        small: face.small,
        // face は窓の月にある明細からだけ作られるため、count は常に 1 以上。
        monthlyAvgYen: Math.round(face.totalYen / count),
        activeMonths: face.activeMonths.size,
      }))
      .sort((a, b) => b.monthlyAvgYen - a.monthlyAvgYen);
  const fixedFaces = toFaces(faceMaps.fixed);
  const variableFaces = toFaces(faceMaps.variable);
  const specialFaces = toFaces(faceMaps.special);
  const incomeFaces = toFaces(faceMaps.income);

  const rhythm = months.map((month) => ({
    month,
    items: rhythmMap
      .get(month)
      .sort((a, b) => b.amountYen - a.amountYen)
      .slice(0, RHYTHM_ITEMS_PER_MONTH),
  }));

  return { months, averages, fixedFaces, variableFaces, specialFaces, incomeFaces, rhythm };
}

/**
 * 選んだ月と「いつも」の差を作る。大カテゴリ単位で、その月の実額と
 * 基準（窓の月平均）を並べ、差額の絶対値が大きい順に返す。
 * @param {Array} cashFlow 正規化済み明細
 * @param {string} monthKey 対象月（YYYY-MM）
 * @param {ReturnType<typeof buildBaselineProfile>} baseline
 * @param {Date} [now]
 */
export function buildMonthComparison(cashFlow, monthKey, baseline, now = new Date()) {
  const rows = asRows(cashFlow);
  const windowMonths = baseline?.months ?? [];
  const count = windowMonths.length;
  const monthSet = new Set(windowMonths);
  const windowTotals = new Map();
  const monthTotals = new Map();
  let income = 0;
  let expense = 0;

  rows.forEach((item) => {
    const month = getMonthKey(item);
    if (!month) return;
    const isTarget = month === monthKey;
    if (!isTarget && !monthSet.has(month)) return;
    if (item.isTransfer) return;
    if (Number(item.amount) > 0) {
      if (isTarget) income += Number(item.amount);
      return;
    }
    if (!isCashOutEntry(item)) return;
    const amountYen = Math.abs(Number(item.amount));
    const { large } = getCategoryParts(item);
    if (isTarget) {
      monthTotals.set(large, (monthTotals.get(large) ?? 0) + amountYen);
      expense += amountYen;
    } else {
      windowTotals.set(large, (windowTotals.get(large) ?? 0) + amountYen);
    }
  });

  const labels = new Set([...windowTotals.keys(), ...monthTotals.keys()]);
  const categories = [...labels]
    .map((label) => {
      const monthYen = monthTotals.get(label) ?? 0;
      const averageYen = count ? Math.round((windowTotals.get(label) ?? 0) / count) : 0;
      return { label, monthYen, averageYen, diffYen: monthYen - averageYen };
    })
    .sort((a, b) => Math.abs(b.diffYen) - Math.abs(a.diffYen));

  const specialItems = listSpecialExpenses(rows, monthKey);

  return {
    month: monthKey,
    isCurrentMonth: monthKey === formatMonthKey(now),
    income,
    expense,
    net: income - expense,
    categories,
    special: {
      totalYen: specialItems.reduce((sum, item) => sum + item.amountYen, 0),
      items: specialItems,
    },
  };
}

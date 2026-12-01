import { getCategoryParts, getExpenseType, isCashOutEntry, isSpecialExpense } from "./classifiers";
import { getMonthKey } from "./shared";
import { formatMonthKey } from "../home/cards";

/**
 * 月次タブの土台。
 * 「いつも」の姿（直近12か月・当月除くの平均と顔ぶれ）を基準として持ち、
 * 画面の数字は選んだ月の実額で出し、差は基準との比較で見せる。
 *
 * 窓の決め方は既存の pastAverages と揃える: 月次集計から当月を除いた
 * 直近12か月。支出の定義は isCashOutEntry（年次キャッシュアウトと共通）。
 */

const asRows = (rows) => (Array.isArray(rows) ? rows : []);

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

  return { months, averages, fixedFaces, variableFaces, specialFaces, incomeFaces };
}

/**
 * 選んだ月の顔ぶれを作る。P/L の4区分ごとに中カテゴリ単位でその月の実額を
 * 集め、「いつも」（基準の月平均）を並べる。基準にあってその月に無い顔ぶれは
 * 実額0として含める（いつもはあるのに今月は無い、が見えるようにするため）。
 * @param {Array} cashFlow 正規化済み明細
 * @param {string} monthKey 対象月（YYYY-MM）
 * @param {ReturnType<typeof buildBaselineProfile>} baseline
 * @returns {{
 *   incomeFaces: Array<{label: string, large: string, small: string, monthYen: number, averageYen: number, diffYen: number}>,
 *   fixedFaces: Array<{label: string, large: string, small: string, monthYen: number, averageYen: number, diffYen: number}>,
 *   variableFaces: Array<{label: string, large: string, small: string, monthYen: number, averageYen: number, diffYen: number}>,
 *   specialFaces: Array<{label: string, large: string, small: string, monthYen: number, averageYen: number, diffYen: number}>,
 * }}
 */
export function buildMonthFaces(cashFlow, monthKey, baseline) {
  const faceMaps = { income: new Map(), fixed: new Map(), variable: new Map(), special: new Map() };
  asRows(cashFlow).forEach((item) => {
    if (getMonthKey(item) !== monthKey) return;
    if (item.isTransfer) return;
    const amount = Number(item.amount ?? 0);
    const { large, small } = getCategoryParts(item);
    const label = small ? `${large}/${small}` : large;
    const add = (type, amountYen) => {
      const face = faceMaps[type].get(label) ?? { label, large, small, monthYen: 0 };
      face.monthYen += amountYen;
      faceMaps[type].set(label, face);
    };
    if (amount > 0) {
      add("income", amount);
      return;
    }
    if (!isCashOutEntry(item)) return;
    const type = isSpecialExpense(item) ? "special" : getExpenseType(item);
    add(type, Math.abs(amount));
  });

  const merge = (type, baselineFaces) => {
    const averages = new Map((baselineFaces ?? []).map((face) => [face.label, face.monthlyAvgYen]));
    const labels = new Set([...faceMaps[type].keys(), ...averages.keys()]);
    return [...labels]
      .map((label) => {
        const face = faceMaps[type].get(label);
        const monthYen = face?.monthYen ?? 0;
        const averageYen = averages.get(label) ?? 0;
        return {
          label,
          large: face?.large ?? label.split("/")[0],
          small: face?.small ?? label.split("/").slice(1).join("/"),
          monthYen,
          averageYen,
          diffYen: monthYen - averageYen,
        };
      })
      .sort((a, b) => b.monthYen - a.monthYen || b.averageYen - a.averageYen);
  };

  return {
    incomeFaces: merge("income", baseline?.incomeFaces),
    fixedFaces: merge("fixed", baseline?.fixedFaces),
    variableFaces: merge("variable", baseline?.variableFaces),
    specialFaces: merge("special", baseline?.specialFaces),
  };
}

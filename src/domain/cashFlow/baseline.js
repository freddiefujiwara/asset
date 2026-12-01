import { formatMonthKey } from "../home/cards";

/**
 * 月次タブの土台。
 * 「いつも」の姿（直近12か月・当月除くの平均と顔ぶれ）を基準として持ち、
 * 画面の数字は選んだ月の実額で出し、差は基準との比較で見せる。
 *
 * 入力は月別集計（GAS の cashFlowMonthly、無ければ明細から組み立てる）。
 * 明細そのものは要らないため、月次タブは全明細の取得を待たずに表示できる。
 * 窓の決め方は既存の pastAverages と揃える: 集計から当月を除いた直近12か月。
 * 支出の定義は年次キャッシュアウトと共通（集計側で織り込み済み）。
 * 平均は円単位に丸める（差額に小数が出ないようにするため）。
 */

const BUCKETS = ["income", "fixed", "variable", "special"];

const asRows = (rows) => (Array.isArray(rows) ? rows : []);

const baselineWindowRows = (aggregates, now) => {
  const currentMonth = formatMonthKey(now);
  return asRows(aggregates)
    .filter((row) => row && row.month !== currentMonth)
    .slice(-12);
};

const splitLabel = (label) => ({
  large: label.split("/")[0],
  small: label.split("/").slice(1).join("/"),
});

/**
 * 「いつも」の姿を作る。
 * @param {Array} aggregates 月別集計（月昇順）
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
export function buildBaselineProfile(aggregates, now = new Date()) {
  const windowRows = baselineWindowRows(aggregates, now);
  const months = windowRows.map((row) => row.month);
  const count = months.length;
  const sum = (key) => windowRows.reduce((acc, row) => acc + (row[key] || 0), 0);
  const incomeTotal = sum("income");
  const expenseTotal = sum("fixed") + sum("variable") + sum("special");
  const average = (total) => (count ? Math.round(total / count) : 0);
  const averages = {
    income: average(incomeTotal),
    expense: average(expenseTotal),
    net: average(incomeTotal - expenseTotal),
    fixed: average(sum("fixed")),
    variable: average(sum("variable")),
    special: average(sum("special")),
  };

  // 顔ぶれは P/L の4区分ごとに、カテゴリ（大/中）単位で月平均を集める。
  const faceMaps = { income: new Map(), fixed: new Map(), variable: new Map(), special: new Map() };
  windowRows.forEach((row) => {
    BUCKETS.forEach((bucket) => {
      const sums = row.categories?.[bucket] ?? {};
      Object.entries(sums).forEach(([label, value]) => {
        const face = faceMaps[bucket].get(label) ?? {
          label,
          ...splitLabel(label),
          totalYen: 0,
          activeMonths: new Set(),
        };
        face.totalYen += Number(value ?? 0);
        face.activeMonths.add(row.month);
        faceMaps[bucket].set(label, face);
      });
    });
  });

  const toFaces = (map) =>
    [...map.values()]
      .map((face) => ({
        label: face.label,
        large: face.large,
        small: face.small,
        // face は窓の月にある集計からだけ作られるため、count は常に 1 以上。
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
 * 選んだ月の顔ぶれを作る。P/L の4区分ごとにカテゴリ単位でその月の実額を
 * 集め、「いつも」（基準の月平均）を並べる。基準にあってその月に無い顔ぶれは
 * 実額0として含める（いつもはあるのに今月は無い、が見えるようにするため）。
 * @param {Object} monthAggregate 対象月の月別集計（無ければ null）
 * @param {ReturnType<typeof buildBaselineProfile>} baseline
 * @returns {{
 *   incomeFaces: Array<{label: string, large: string, small: string, monthYen: number, averageYen: number, diffYen: number}>,
 *   fixedFaces: Array<{label: string, large: string, small: string, monthYen: number, averageYen: number, diffYen: number}>,
 *   variableFaces: Array<{label: string, large: string, small: string, monthYen: number, averageYen: number, diffYen: number}>,
 *   specialFaces: Array<{label: string, large: string, small: string, monthYen: number, averageYen: number, diffYen: number}>,
 * }}
 */
export function buildMonthFaces(monthAggregate, baseline) {
  const merge = (bucket, baselineFaces) => {
    const averages = new Map((baselineFaces ?? []).map((face) => [face.label, face.monthlyAvgYen]));
    const monthSums = monthAggregate?.categories?.[bucket] ?? {};
    const labels = new Set([...Object.keys(monthSums), ...averages.keys()]);
    return [...labels]
      .map((label) => {
        const monthYen = Number(monthSums[label] ?? 0);
        const averageYen = averages.get(label) ?? 0;
        return {
          label,
          ...splitLabel(label),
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

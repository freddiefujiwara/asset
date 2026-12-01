import { formatMonthKey } from "../home/cards";

/**
 * 月次タブの土台。
 * 「いつも」の姿（直近12か月・当月除くの平均）を基準として持ち、
 * 画面の数字は選んだ月の実額で出し、差は基準との比較で見せる。
 *
 * 入力は月別集計（GAS の cashFlowMonthly、無ければ明細から組み立てる）。
 * 明細そのものは要らないため、月次タブは全明細の取得を待たずに表示できる。
 * 窓の決め方は既存の pastAverages と揃える: 集計から当月を除いた直近12か月。
 * 支出の定義は年次キャッシュアウトと共通（集計側で織り込み済み）。
 * 平均は円単位に丸める（差額に小数が出ないようにするため）。
 */

const asRows = (rows) => (Array.isArray(rows) ? rows : []);

const baselineWindowRows = (aggregates, now) => {
  const currentMonth = formatMonthKey(now);
  return asRows(aggregates)
    .filter((row) => row && row.month !== currentMonth)
    .slice(-12);
};

/**
 * 「いつも」の姿を作る。
 * @param {Array} aggregates 月別集計（月昇順）
 * @param {Date} [now]
 * @returns {{
 *   months: string[],
 *   averages: {income: number, expense: number, net: number, fixed: number, variable: number, special: number},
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

  return { months, averages };
}

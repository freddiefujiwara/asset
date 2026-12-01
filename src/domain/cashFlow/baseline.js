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

const DETAIL_BUCKETS = ["income", "fixed", "variable", "special"];

/**
 * 選んだ月のカテゴリ別内訳を作る（P/L のアコーディオン用）。
 * 「いつも」は基準の窓（当月を除く直近12か月）での同じカテゴリの平均で、
 * 窓に無い月は 0 として数える。並びはその月の金額の大きい順。
 * @param {Array} aggregates 月別集計（月昇順）
 * @param {string} month 対象月（"YYYY-MM"）
 * @param {Date} [now]
 * @returns {{income: Array, fixed: Array, variable: Array, special: Array}}
 *   各要素は { label, monthYen, averageYen, diffYen }
 */
export function buildMonthCategoryDetails(aggregates, month, now = new Date()) {
  const rows = asRows(aggregates);
  const target = rows.find((row) => row && row.month === month) ?? null;
  const windowRows = baselineWindowRows(rows, now);
  const count = windowRows.length;
  const details = {};
  for (const bucket of DETAIL_BUCKETS) {
    const categories = target?.categories?.[bucket] ?? {};
    details[bucket] = Object.entries(categories)
      .map(([label, monthYen]) => {
        const total = windowRows.reduce(
          (acc, row) => acc + (row.categories?.[bucket]?.[label] ?? 0),
          0,
        );
        const averageYen = count ? Math.round(total / count) : 0;
        return { label, monthYen, averageYen, diffYen: monthYen - averageYen };
      })
      .sort((a, b) => b.monthYen - a.monthYen);
  }
  return details;
}

// 年次タブの土台。月別集計を年単位にまとめ直し、月次と同じ P/L の形で出す。
// 「いつも」は、対象年と同じ月（MM）がそろっている年（対象年を除く）の
// 直近5年の平均。年の途中経過（例：今年の1〜11月）でも、同じ月までの
// 合計同士で比べるため、少なく見えすぎない。

const YEAR_BASELINE_COUNT = 5;

const sortedRows = (aggregates) =>
  asRows(aggregates)
    .filter((row) => row && typeof row.month === "string")
    .slice()
    .sort((a, b) => a.month.localeCompare(b.month));

// 集計に現れる年の一覧（昇順）。
export function listCashFlowYears(aggregates) {
  return [...new Set(sortedRows(aggregates).map((row) => row.month.slice(0, 4)))];
}

// 対象年の行と、その月（MM）の並び。
const yearContext = (aggregates, year) => {
  const rows = sortedRows(aggregates);
  const targetRows = rows.filter((row) => row.month.startsWith(`${year}-`));
  const monthParts = targetRows.map((row) => row.month.slice(5));
  return { rows, targetRows, monthParts };
};

// 「いつも」の対象年（対象年と同じ月がそろっている年、直近5年）。
// 対象年にデータが無い（月が空）ときは比較対象も無し。
const baselineYearsFor = (rows, year, monthParts) =>
  monthParts.length === 0
    ? []
    : listCashFlowYears(rows)
        .filter((candidate) => candidate !== year)
        .filter((candidate) =>
          monthParts.every((part) => rows.some((row) => row.month === `${candidate}-${part}`)),
        )
        .slice(-YEAR_BASELINE_COUNT);

// 対象年と比較対象年の、同じ月（MM）範囲での合計。
const sumOverMonthParts = (rows, targetYear, monthParts, key) =>
  monthParts.reduce((acc, part) => {
    const row = rows.find((entry) => entry.month === `${targetYear}-${part}`);
    return acc + (row?.[key] || 0);
  }, 0);

/**
 * 選んだ年の収支（合計と「いつも」）を作る。
 * @param {Array} aggregates 月別集計
 * @param {string} year 対象年（"YYYY"）
 * @returns {{
 *   months: string[],
 *   totals: {income: number, expense: number, net: number, fixed: number, variable: number, special: number},
 *   averages: {income: number, expense: number, net: number, fixed: number, variable: number, special: number},
 *   baselineYears: string[],
 * }}
 */
export function buildYearStatement(aggregates, year) {
  const { rows, targetRows, monthParts } = yearContext(aggregates, year);
  const baselineYears = baselineYearsFor(rows, year, monthParts);
  const count = baselineYears.length;
  const sumTarget = (key) => targetRows.reduce((acc, row) => acc + (row[key] || 0), 0);
  const averageOf = (key) => {
    if (!count) {
      return 0;
    }
    const total = baselineYears.reduce(
      (acc, candidate) => acc + sumOverMonthParts(rows, candidate, monthParts, key),
      0,
    );
    return Math.round(total / count);
  };
  const totals = {
    income: sumTarget("income"),
    fixed: sumTarget("fixed"),
    variable: sumTarget("variable"),
    special: sumTarget("special"),
  };
  totals.expense = totals.fixed + totals.variable + totals.special;
  totals.net = totals.income - totals.expense;
  const averages = {
    income: averageOf("income"),
    fixed: averageOf("fixed"),
    variable: averageOf("variable"),
    special: averageOf("special"),
  };
  averages.expense = averages.fixed + averages.variable + averages.special;
  averages.net = averages.income - averages.expense;
  return { months: targetRows.map((row) => row.month), totals, averages, baselineYears };
}

/**
 * 選んだ年のカテゴリ別内訳を作る（年次 P/L のアコーディオン用）。
 * 形は月の内訳と同じで、monthYen には年の合計が入る。「いつも」は
 * 比較対象年（同じ月がそろっている直近5年）の同じカテゴリの平均。
 * @param {Array} aggregates 月別集計
 * @param {string} year 対象年（"YYYY"）
 */
export function buildYearCategoryDetails(aggregates, year) {
  const { rows, targetRows, monthParts } = yearContext(aggregates, year);
  const baselineYears = baselineYearsFor(rows, year, monthParts);
  const count = baselineYears.length;
  const sumCategory = (sourceRows, bucket, label) =>
    sourceRows.reduce((acc, row) => acc + (row.categories?.[bucket]?.[label] ?? 0), 0);
  const sumCategoryOverMonthParts = (targetYear, bucket, label) =>
    sumCategory(
      monthParts
        .map((part) => rows.find((entry) => entry.month === `${targetYear}-${part}`))
        .filter(Boolean),
      bucket,
      label,
    );
  const details = {};
  for (const bucket of DETAIL_BUCKETS) {
    const labels = new Set();
    targetRows.forEach((row) => {
      Object.keys(row.categories?.[bucket] ?? {}).forEach((label) => labels.add(label));
    });
    details[bucket] = [...labels]
      .map((label) => {
        const monthYen = sumCategory(targetRows, bucket, label);
        const baselineTotal = baselineYears.reduce(
          (acc, candidate) => acc + sumCategoryOverMonthParts(candidate, bucket, label),
          0,
        );
        const averageYen = count ? Math.round(baselineTotal / count) : 0;
        return { label, monthYen, averageYen, diffYen: monthYen - averageYen };
      })
      .sort((a, b) => b.monthYen - a.monthYen);
  }
  return details;
}

/**
 * 月次タブ下部の推移グラフ用に、対象月までの直近 count か月を
 * 収入・支出合計・純収支の3値へ畳む。年次の推移グラフが
 * 年単位で見せる推移の、月単位版。
 * @param {Array} aggregates 月別集計（月昇順）
 * @param {string} endMonth 対象月（"YYYY-MM"）。集計に無い月は
 *   その月の手前で切り、空配列を返す。
 * @param {number} [count]
 * @returns {Array<{month: string, income: number, fixed: number, variable: number, special: number, expense: number, net: number, prevExpense: number|null}>}
 *   月昇順。支出合計は fixed + variable + special。内訳も返すのは、
 *   グラフの下に年次と同じ形のテーブルを出すため。
 */
export function buildMonthlyTrend(aggregates, endMonth, count = 12) {
  const rows = asRows(aggregates);
  const endIndex = rows.findIndex((row) => row && row.month === endMonth);
  if (endIndex < 0) {
    return [];
  }
  const expenseOf = (row) => (row.fixed || 0) + (row.variable || 0) + (row.special || 0);
  const expenseByMonth = new Map(rows.map((row) => [row.month, expenseOf(row)]));
  return rows.slice(Math.max(0, endIndex - count + 1), endIndex + 1).map((row) => {
    const income = row.income || 0;
    const fixed = row.fixed || 0;
    const variable = row.variable || 0;
    const special = row.special || 0;
    const expense = fixed + variable + special;
    // 前年同月（12か月前）の支出合計。グラフで当年の支出に重ねて
    // 点線で比べるための値で、前年のデータが無い月は null。
    const [year, monthPart] = row.month.split("-");
    const prevExpense = expenseByMonth.get(`${Number(year) - 1}-${monthPart}`) ?? null;
    return { month: row.month, income, fixed, variable, special, expense, net: income - expense, prevExpense };
  });
}

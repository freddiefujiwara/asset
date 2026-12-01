import { describe, expect, it } from "vitest";
import {
  buildBaselineProfile,
  buildMonthCategoryDetails,
  buildYearCategoryDetails,
  buildYearStatement,
  listCashFlowYears,
  buildMonthlyTrend,
} from "./baseline";

const NOW = new Date(2026, 11, 1); // 2026-12-01（当月は 2026-12）
const WINDOW = [
  "2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05",
  "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11",
];

const aggRow = (month, totals = {}) => ({
  month,
  income: totals.income ?? 1_000_000,
  fixed: totals.fixed ?? 300_000,
  variable: totals.variable ?? 150_000,
  special: totals.special ?? 50_000,
  categories: { income: {}, fixed: {}, variable: {}, special: {} },
});

// 2025-11 は窓の外（13件目として切り捨て）、2026-12 は当月（除外）を
// 確認するため混ぜる。
const aggregates = [
  aggRow("2025-11", { income: 9_999_999, fixed: 9_999_999, variable: 9_999_999, special: 9_999_999 }),
  ...WINDOW.map((month) => aggRow(month)),
  aggRow("2026-12", { income: 8_888_888, fixed: 8_888_888, variable: 8_888_888, special: 8_888_888 }),
];

describe("buildBaselineProfile", () => {
  it("窓は当月を除く直近12か月、平均は月別集計から作る", () => {
    const profile = buildBaselineProfile(aggregates, NOW);
    expect(profile.months).toEqual(WINDOW);
    expect(profile.averages).toEqual({
      income: 1_000_000,
      expense: 500_000,
      net: 500_000,
      fixed: 300_000,
      variable: 150_000,
      special: 50_000,
    });
  });

  it("集計に無い項目は0として平均する", () => {
    const profile = buildBaselineProfile([{ month: "2026-11", income: 1_200 }], NOW);
    expect(profile.months).toEqual(["2026-11"]);
    expect(profile.averages).toEqual({ income: 1_200, expense: 0, net: 1_200, fixed: 0, variable: 0, special: 0 });
  });

  it("データが無い場合はゼロで返す", () => {
    const profile = buildBaselineProfile(null, NOW);
    expect(profile.months).toEqual([]);
    expect(profile.averages).toEqual({ income: 0, expense: 0, net: 0, fixed: 0, variable: 0, special: 0 });
    const onlyCurrent = buildBaselineProfile([null, aggRow("2026-12")], NOW);
    expect(onlyCurrent.months).toEqual([]);
  });
});

describe("buildMonthCategoryDetails", () => {
  const detailRow = (month, fixedCats) => ({
    month,
    income: 0,
    fixed: 0,
    variable: 0,
    special: 0,
    categories: { income: {}, fixed: fixedCats, variable: {}, special: {} },
  });
  // 窓は 2025-12〜2026-11（NOW の当月 2026-12 を除く）。対象月 2026-10 も窓に含まれる。
  const rows = [
    ...WINDOW.filter((m) => m !== "2026-10").map((m) => detailRow(m, { "住宅/ローン返済": 100_000 })),
    detailRow("2026-10", { "住宅/ローン返済": 220_000, "通信費/携帯": 6_000 }),
    detailRow("2026-12", { "住宅/ローン返済": 9_999_999 }),
  ];

  it("カテゴリ別の実額・いつも・差を金額の大きい順に返す", () => {
    const details = buildMonthCategoryDetails(rows, "2026-10", NOW);
    // ローンの平均 = (100,000×11 + 220,000) / 12 = 110,000。携帯は窓では対象月だけ。
    expect(details.fixed).toEqual([
      { label: "住宅/ローン返済", monthYen: 220_000, averageYen: 110_000, diffYen: 110_000 },
      { label: "通信費/携帯", monthYen: 6_000, averageYen: 500, diffYen: 5_500 },
    ]);
    expect(details.income).toEqual([]);
    expect(details.variable).toEqual([]);
    expect(details.special).toEqual([]);
  });

  it("窓が空（当月だけ）の場合はいつもを0として差を出す", () => {
    const details = buildMonthCategoryDetails(
      [detailRow("2026-12", { "住宅/ローン返済": 120_000 })],
      "2026-12",
      NOW,
    );
    expect(details.fixed).toEqual([
      { label: "住宅/ローン返済", monthYen: 120_000, averageYen: 0, diffYen: 120_000 },
    ]);
  });

  it("集計に無い月は全区分とも空で返す", () => {
    expect(buildMonthCategoryDetails(rows, "2024-01", NOW)).toEqual({
      income: [],
      fixed: [],
      variable: [],
      special: [],
    });
  });

  it("データが無い場合も全区分とも空で返す", () => {
    expect(buildMonthCategoryDetails(null, "2026-10", NOW)).toEqual({
      income: [],
      fixed: [],
      variable: [],
      special: [],
    });
  });
});

describe("yearly statement", () => {
  // 2023・2024 は12か月そろった年、2025 は1〜2月だけの途中経過の年。
  // 月ごとの値は income=100, fixed=30, variable=10, special=0 で固定し、
  // 2025-01 だけ income=300 にして「同じ月までの比較」を確かめる。
  const yearRow = (month, totals = {}) => ({
    month,
    income: totals.income ?? 100,
    fixed: totals.fixed ?? 30,
    variable: totals.variable ?? 10,
    special: totals.special ?? 0,
    categories: {
      income: { "収入/給与": totals.income ?? 100 },
      fixed: { "住宅/ローン返済": totals.fixed ?? 30 },
      variable: {},
      special: {},
    },
  });
  const monthsOf = (year, count) =>
    Array.from({ length: count }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
  const yearAggregates = [
    ...monthsOf("2023", 12).map((m) => yearRow(m)),
    ...monthsOf("2024", 12).map((m) => yearRow(m)),
    yearRow("2025-01", { income: 300 }),
    yearRow("2025-02"),
  ];

  it("listCashFlowYears は年の一覧を昇順で返す", () => {
    expect(listCashFlowYears(yearAggregates)).toEqual(["2023", "2024", "2025"]);
    expect(listCashFlowYears(null)).toEqual([]);
    expect(listCashFlowYears([null, { month: 2025 }, yearRow("2025-03")])).toEqual(["2025"]);
  });

  it("buildYearStatement は年の合計と、そろった年の平均を返す", () => {
    const statement = buildYearStatement(yearAggregates, "2024");
    expect(statement.months).toEqual(monthsOf("2024", 12));
    expect(statement.totals).toEqual({
      income: 1200, fixed: 360, variable: 120, special: 0, expense: 480, net: 720,
    });
    // 比較対象は 2023 のみ（2025 は12か月そろっていない）
    expect(statement.baselineYears).toEqual(["2023"]);
    expect(statement.averages).toEqual({
      income: 1200, fixed: 360, variable: 120, special: 0, expense: 480, net: 720,
    });
  });

  it("途中経過の年は、同じ月までの合計同士で比べる", () => {
    const statement = buildYearStatement(yearAggregates, "2025");
    expect(statement.months).toEqual(["2025-01", "2025-02"]);
    expect(statement.totals.income).toBe(400);
    expect(statement.baselineYears).toEqual(["2023", "2024"]);
    // 1〜2月の平均: income (100+100 + 100+100) / 2年 = 200
    expect(statement.averages.income).toBe(200);
    expect(statement.averages.fixed).toBe(60);
  });

  it("データの無い年はゼロで返し、比較対象も無い", () => {
    const statement = buildYearStatement(yearAggregates, "2030");
    expect(statement.months).toEqual([]);
    expect(statement.totals).toEqual({
      income: 0, fixed: 0, variable: 0, special: 0, expense: 0, net: 0,
    });
    expect(statement.baselineYears).toEqual([]);
    expect(statement.averages.income).toBe(0);
  });

  it("buildYearCategoryDetails は年のカテゴリ合計と比較年の平均を返す", () => {
    const details = buildYearCategoryDetails(yearAggregates, "2025");
    expect(details.fixed).toEqual([
      { label: "住宅/ローン返済", monthYen: 60, averageYen: 60, diffYen: 0 },
    ]);
    expect(details.income).toEqual([
      { label: "収入/給与", monthYen: 400, averageYen: 200, diffYen: 200 },
    ]);
    expect(details.variable).toEqual([]);
    expect(buildYearCategoryDetails(null, "2025")).toEqual({
      income: [], fixed: [], variable: [], special: [],
    });
  });
});

describe("yearly statement with ragged rows", () => {
  it("カテゴリが欠けた行は0として数え、落ちない", () => {
    const ragged = [
      // categories 自体が無い行
      { month: "2024-01", income: 100, fixed: 30, variable: 10, special: 0 },
      // categories はあるが対象区分が無い行
      { month: "2024-02", income: 100, fixed: 30, variable: 10, special: 0, categories: { income: {} } },
      {
        month: "2025-01", income: 100, fixed: 30, variable: 10, special: 0,
        categories: { income: {}, fixed: { "住宅/ローン返済": 30 }, variable: {}, special: {} },
      },
      { month: "2025-02", income: 100, fixed: 30, variable: 10, special: 0 },
    ];
    const details = buildYearCategoryDetails(ragged, "2025");
    expect(details.fixed).toEqual([
      { label: "住宅/ローン返済", monthYen: 30, averageYen: 0, diffYen: 30 },
    ]);
    const statement = buildYearStatement(ragged, "2025");
    expect(statement.totals.fixed).toBe(60);
    expect(statement.baselineYears).toEqual(["2024"]);
  });
});

describe("buildMonthlyTrend", () => {
  it("returns the 12 months ending at the target month with income, expense and net", () => {
    const trend = buildMonthlyTrend(aggregates, "2026-11");
    expect(trend).toHaveLength(12);
    expect(trend[0].month).toBe("2025-12");
    expect(trend.at(-1)).toEqual({ month: "2026-11", income: 1_000_000, fixed: 300_000, variable: 150_000, special: 50_000, expense: 500_000, net: 500_000, prevExpense: 29_999_997 });
  });

  it("includes the current month when it is the target", () => {
    const trend = buildMonthlyTrend(aggregates, "2026-12");
    expect(trend.at(-1)).toEqual({ month: "2026-12", income: 8_888_888, fixed: 8_888_888, variable: 8_888_888, special: 8_888_888, expense: 26_666_664, net: -17_777_776, prevExpense: 500_000 });
  });

  it("returns fewer rows near the start of the data", () => {
    const trend = buildMonthlyTrend(aggregates, "2025-12");
    expect(trend.map((row) => row.month)).toEqual(["2025-11", "2025-12"]);
  });

  it("respects an explicit count", () => {
    const trend = buildMonthlyTrend(aggregates, "2026-11", 3);
    expect(trend.map((row) => row.month)).toEqual(["2026-09", "2026-10", "2026-11"]);
  });

  it("returns an empty array for a month outside the aggregates", () => {
    expect(buildMonthlyTrend(aggregates, "2030-01")).toEqual([]);
    expect(buildMonthlyTrend(null, "2026-11")).toEqual([]);
    expect(buildMonthlyTrend([], "2026-11")).toEqual([]);
  });

  it("treats missing totals as zero", () => {
    const ragged = [{ month: "2026-01" }, { month: "2026-02", income: 100 }];
    expect(buildMonthlyTrend(ragged, "2026-02")).toEqual([
      { month: "2026-01", income: 0, fixed: 0, variable: 0, special: 0, expense: 0, net: 0, prevExpense: null },
      { month: "2026-02", income: 100, fixed: 0, variable: 0, special: 0, expense: 0, net: 100, prevExpense: null },
    ]);
  });
});

describe("buildMonthlyTrend prevExpense", () => {
  it("aligns prevExpense to the same month of the previous year", () => {
    const rows = [];
    for (let i = 0; i < 26; i += 1) {
      const d = new Date(2024, 10 + i, 1);
      const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      rows.push(aggRow(month, { fixed: (i + 1) * 1000, variable: 0, special: 0 }));
    }
    const trend = buildMonthlyTrend(rows, "2026-11");
    // 窓は 2025-12..2026-11。2025-12 の支出は 14,000、前年同月（2024-12）は 2,000。
    expect(trend[0]).toMatchObject({ month: "2025-12", expense: 14_000, prevExpense: 2_000 });
    // 2026-11 の支出は 25,000、前年同月（2025-11）は 13,000。
    expect(trend.at(-1)).toMatchObject({ month: "2026-11", expense: 25_000, prevExpense: 13_000 });
  });
});

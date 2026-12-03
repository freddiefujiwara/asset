import { describe, expect, it } from "vitest";
import {
  ASSET_COMPOSITION_CATEGORIES,
  buildAssetHistory,
  buildMonthlyAssetComposition,
  buildYearlyAssetChange,
} from "./assetHistory";

describe("buildAssetHistory", () => {
  it("returns an empty array for non-array input", () => {
    expect(buildAssetHistory(null)).toEqual([]);
    expect(buildAssetHistory(undefined)).toEqual([]);
    expect(buildAssetHistory("rows")).toEqual([]);
  });

  it("converts string amounts to numbers and sorts by date ascending", () => {
    const rows = [
      { "日付": "2026-12-02", "合計": "78,270,686", "預金・現金": "7,445,481", "投資信託": "50,057,531" },
      { "日付": "2014-09-30", "合計": "1200000", "預金・現金": "1200000", "投資信託": "" },
    ];
    expect(buildAssetHistory(rows)).toEqual([
      { date: "2014-09-30", total: 1200000, categories: { "預金・現金": 1200000, "投資信託": 0 } },
      { date: "2026-12-02", total: 78270686, categories: { "預金・現金": 7445481, "投資信託": 50057531 } },
    ]);
  });

  it("drops rows without a valid date or an empty total", () => {
    const rows = [
      null,
      "not-a-row",
      { "日付": "2026/12/02", "合計": "100" },
      { "合計": "100" },
      { "日付": 20261202, "合計": "100" },
      { "日付": "2026-12-02", "合計": "" },
      { "日付": "2026-12-02" },
      { "日付": "2026-12-01", "合計": "500" },
    ];
    expect(buildAssetHistory(rows)).toEqual([
      { date: "2026-12-01", total: 500, categories: {} },
    ]);
  });

  it("also reads the English column names (date / total)", () => {
    const rows = [
      { date: "2026-12-02", total: "78,270,686", deposit: "7,445,481", fund: "50,057,531" },
      { date: "2014-09-30", total: 1200000, deposit: 1200000 },
    ];
    expect(buildAssetHistory(rows)).toEqual([
      { date: "2014-09-30", total: 1200000, categories: { deposit: 1200000 } },
      { date: "2026-12-02", total: 78270686, categories: { deposit: 7445481, fund: 50057531 } },
    ]);
  });

  it("keeps rows that share the same date in input order", () => {
    const rows = [
      { "日付": "2026-12-02", "合計": "200" },
      { "日付": "2026-12-02", "合計": "100" },
    ];
    expect(buildAssetHistory(rows).map((point) => point.total)).toEqual([200, 100]);
  });

  it("accepts numeric cell values as well as strings", () => {
    expect(buildAssetHistory([{ "日付": "2026-12-02", "合計": 1234 }])).toEqual([
      { date: "2026-12-02", total: 1234, categories: {} },
    ]);
  });
});

describe("buildMonthlyAssetComposition", () => {
  it("reduces daily points to the last day of each month with English keys", () => {
    const points = buildAssetHistory([
      { date: "2026-11-30", total: "300", deposit: "100", fund: "200" },
      { date: "2026-12-01", total: "310", deposit: "110", fund: "200" },
      { date: "2026-12-02", total: "330", deposit: "120", fund: "210" },
    ]);
    expect(buildMonthlyAssetComposition(points)).toEqual([
      {
        month: "2026-11",
        total: 300,
        segments: { deposit: 100, stock: 0, fund: 200, pension: 0, crypto: 0, point: 0 },
      },
      {
        month: "2026-12",
        total: 330,
        segments: { deposit: 120, stock: 0, fund: 210, pension: 0, crypto: 0, point: 0 },
      },
    ]);
  });

  it("reads the Japanese Money Forward column names", () => {
    const points = buildAssetHistory([
      { "日付": "2014-09-30", "合計": "1200000", "預金・現金": "1200000", "株式(現物)": "0", "投資信託": "0", "年金": "0", "暗号資産": "0", "ポイント": "0" },
    ]);
    const monthly = buildMonthlyAssetComposition(points);
    expect(monthly).toHaveLength(1);
    expect(monthly[0].segments.deposit).toBe(1200000);
    expect(monthly[0].total).toBe(1200000);
  });

  it("clamps negative values, skips months without categories and bad dates", () => {
    const monthly = buildMonthlyAssetComposition([
      { date: "2026-01-31", total: 0, categories: { deposit: -50, fund: 100 } },
      { date: "2026-02-28", total: 0, categories: {} },
      { date: "2026-03-31", total: 5 },
      { date: "bad", total: 0, categories: { deposit: 1 } },
      null,
    ]);
    expect(monthly).toEqual([
      {
        month: "2026-01",
        total: 100,
        segments: { deposit: 0, stock: 0, fund: 100, pension: 0, crypto: 0, point: 0 },
      },
    ]);
    expect(buildMonthlyAssetComposition(null)).toEqual([]);
    expect(buildMonthlyAssetComposition(undefined)).toEqual([]);
  });

  it("exposes the six category definitions with labels and colors", () => {
    expect(ASSET_COMPOSITION_CATEGORIES.map((def) => def.label)).toEqual([
      "預金・現金",
      "株式",
      "投資信託",
      "年金",
      "暗号資産",
      "ポイント",
    ]);
  });
});

describe("buildYearlyAssetChange", () => {
  const points = [
    { date: "2014-12-31", total: 1000000 },
    { date: "2015-06-30", total: 1500000 },
    { date: "2015-12-31", total: 2000000 },
    { date: "2016-12-31", total: 1700000 },
  ];
  const monthly = [
    { month: "2015-01", income: 500000, fixed: 100000, variable: 50000, special: 0 },
    { month: "2015-02", income: 500000, fixed: 100000, variable: 50000, special: 100000 },
    { month: "2016-03", income: 400000, fixed: 100000, variable: 50000, special: 0 },
  ];

  it("splits each year's asset change into net savings and the rest", () => {
    expect(buildYearlyAssetChange(points, monthly)).toEqual([
      { year: "2015", endDate: "2015-12-31", yearEndTotal: 2000000, delta: 1000000, net: 600000, market: 400000, deltaRate: null, netRate: null, marketRate: null },
      { year: "2016", endDate: "2016-12-31", yearEndTotal: 1700000, delta: -300000, net: 250000, market: -550000, deltaRate: -0.15, netRate: 0.125, marketRate: -0.275 },
    ]);
  });

  it("uses the latest point of the year as the year-end value", () => {
    const result = buildYearlyAssetChange(
      [
        { date: "2020-12-31", total: 100 },
        { date: "2021-03-01", total: 130 },
        { date: "2021-12-15", total: 120 },
      ],
      [],
    );
    expect(result).toEqual([
      { year: "2021", endDate: "2021-12-15", yearEndTotal: 120, delta: 20, net: null, market: null, deltaRate: null, netRate: null, marketRate: null },
    ]);
  });

  it("keeps the latest date of the year even when points are unordered", () => {
    const result = buildYearlyAssetChange(
      [
        { date: "2020-12-31", total: 100 },
        { date: "2021-12-31", total: 300 },
        { date: "2021-06-30", total: 999 },
      ],
      [],
    );
    expect(result).toEqual([
      { year: "2021", endDate: "2021-12-31", yearEndTotal: 300, delta: 200, net: null, market: null, deltaRate: null, netRate: null, marketRate: null },
    ]);
  });

  it("returns net and market as null when the year has no monthly aggregates", () => {
    const result = buildYearlyAssetChange(points, []);
    expect(result.map((row) => [row.net, row.market])).toEqual([
      [null, null],
      [null, null],
    ]);
  });

  it("computes rates against the previous year-end total from the second row on", () => {
    const result = buildYearlyAssetChange(
      [
        { date: "2019-12-31", total: 1000000 },
        { date: "2020-12-31", total: 2000000 },
        { date: "2021-12-31", total: 2500000 },
      ],
      [{ month: "2021-05", income: 300000, fixed: 0, variable: 0, special: 0 }],
    );
    expect(result[0]).toMatchObject({ year: "2020", deltaRate: null, netRate: null, marketRate: null });
    expect(result[1]).toMatchObject({
      year: "2021",
      deltaRate: 0.25,
      netRate: 0.15,
      marketRate: 0.1,
    });
  });

  it("leaves rates null when the previous year-end total is zero", () => {
    const result = buildYearlyAssetChange(
      [
        { date: "2019-12-31", total: 0 },
        { date: "2020-12-31", total: 0 },
        { date: "2021-12-31", total: 500 },
      ],
      [],
    );
    expect(result[1]).toMatchObject({ year: "2021", deltaRate: null, netRate: null, marketRate: null });
  });

  it("skips points with invalid dates and entries with invalid months", () => {
    const result = buildYearlyAssetChange(
      [
        { date: "2020/12/31", total: 100 },
        null,
        { date: "2020-12-31", total: 100 },
        { date: "2021-12-31", total: 300 },
      ],
      [
        { month: "2021/01", income: 999, fixed: 0, variable: 0, special: 0 },
        null,
        { month: "2021-01", income: 250, fixed: 30, variable: 20, special: 0 },
      ],
    );
    expect(result).toEqual([
      { year: "2021", endDate: "2021-12-31", yearEndTotal: 300, delta: 200, net: 200, market: 0, deltaRate: null, netRate: null, marketRate: null },
    ]);
  });

  it("returns an empty array for non-array inputs", () => {
    expect(buildYearlyAssetChange(null, null)).toEqual([]);
    expect(buildYearlyAssetChange(undefined, "monthly")).toEqual([]);
    expect(buildYearlyAssetChange([], [])).toEqual([]);
  });
});

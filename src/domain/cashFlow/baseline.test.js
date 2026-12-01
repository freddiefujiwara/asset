import { describe, expect, it } from "vitest";
import { buildBaselineProfile } from "./baseline";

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

import { describe, expect, it } from "vitest";
import { buildBaselineProfile, buildMonthFaces } from "./baseline";

const NOW = new Date(2026, 11, 1); // 2026-12-01（当月は 2026-12）
const WINDOW = [
  "2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05",
  "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11",
];

const monthlyRow = (month, value = 0) => ({
  month,
  income: value || 1_000_000,
  expense: value || 500_000,
  net: value || 500_000,
  fixed: value || 300_000,
  variable: value || 150_000,
  special: value || 50_000,
  exclude: 0,
});

// 2025-11 は窓の外（13件目として切り捨て）、2026-12 は当月（除外）を確認するため混ぜる。
const monthlyData = [
  monthlyRow("2025-11", 9_999_999),
  ...WINDOW.map((month) => monthlyRow(month)),
  monthlyRow("2026-12", 8_888_888),
];

const entry = (date, amount, category, extra = {}) => ({
  date,
  amount,
  category,
  name: `${category}の明細`,
  isTransfer: false,
  ...extra,
});

const cashFlow = [];
WINDOW.forEach((month) => {
  if (month !== "2026-05") {
    cashFlow.push(entry(`${month}-27`, -61_000, "住宅/ローン返済"));
    cashFlow.push(entry(`${month}-15`, -4_000, "保険/医療保険"));
  }
});
cashFlow.push(
  entry("2026-01-10", -990, "通信費/情報サービス"),
  entry("2026-02-14", -9_000, "水道・光熱費"),
  entry("2026-03-05", -100_000, "特別な支出/家具・家電"),
  entry("2026-03-06", -50_000, "特別な支出/その他特別な支出"),
  entry("2026-03-07", -200_000, "現金・カード/カード引き落とし"),
  entry("2026-03-08", -500_000, "振替", { isTransfer: true }),
  entry("2026-03-25", 800_000, "収入/給与"),
  entry("2026-03-12", -10_000, "食費/食料品"),
  entry("2026-10-12", -10_000, "食費/食料品"),
  entry("2026-11-12", -10_000, "食費/食料品"),
  entry("2026-11-03", -5_000, "交通費/電車"),
  entry("2026-11-25", 900_000, "収入/給与"),
  entry("2026-11-08", -300_000, "振替", { isTransfer: true }),
  entry("2026-11-09", -50_000, "現金・カード/ATM引き出し"),
  entry("2025-06-27", -61_000, "住宅/ローン返済"),
  entry("", -1_000, "食費/食料品"),
);

describe("buildBaselineProfile", () => {
  it("窓は当月を除く直近12か月、平均は月次集計から作る", () => {
    const profile = buildBaselineProfile(cashFlow, monthlyData, NOW);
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

  it("固定費の顔ぶれは中カテゴリ単位の月平均と、支出があった月数", () => {
    const profile = buildBaselineProfile(cashFlow, monthlyData, NOW);
    expect(profile.fixedFaces).toEqual([
      { label: "住宅/ローン返済", large: "住宅", small: "ローン返済", monthlyAvgYen: 55_917, activeMonths: 11 },
      { label: "保険/医療保険", large: "保険", small: "医療保険", monthlyAvgYen: 3_667, activeMonths: 11 },
      { label: "食費/食料品", large: "食費", small: "食料品", monthlyAvgYen: 2_500, activeMonths: 3 },
      { label: "水道・光熱費", large: "水道・光熱費", small: "", monthlyAvgYen: 750, activeMonths: 1 },
      { label: "通信費/情報サービス", large: "通信費", small: "情報サービス", monthlyAvgYen: 83, activeMonths: 1 },
    ]);
  });

  it("収入・変動費・特別な支出の顔ぶれも中カテゴリ単位の月平均で返す", () => {
    const profile = buildBaselineProfile(cashFlow, monthlyData, NOW);
    expect(profile.incomeFaces).toEqual([
      { label: "収入/給与", large: "収入", small: "給与", monthlyAvgYen: 141_667, activeMonths: 2 },
    ]);
    expect(profile.variableFaces).toEqual([
      { label: "交通費/電車", large: "交通費", small: "電車", monthlyAvgYen: 417, activeMonths: 1 },
    ]);
    expect(profile.specialFaces).toEqual([
      { label: "特別な支出/家具・家電", large: "特別な支出", small: "家具・家電", monthlyAvgYen: 8_333, activeMonths: 1 },
      { label: "特別な支出/その他特別な支出", large: "特別な支出", small: "その他特別な支出", monthlyAvgYen: 4_167, activeMonths: 1 },
    ]);
  });

  it("金額の無い明細は0として扱う（顔ぶれに金額を足さない）", () => {
    const rows = [entry("2026-11-05", undefined, "住宅/ローン返済")];
    const profile = buildBaselineProfile(rows, monthlyData, NOW);
    expect(profile.fixedFaces).toEqual([
      { label: "住宅/ローン返済", large: "住宅", small: "ローン返済", monthlyAvgYen: 0, activeMonths: 1 },
    ]);
  });

  it("月次集計に無い項目は0として平均する", () => {
    const profile = buildBaselineProfile([], [{ month: "2026-11", income: 1_200 }], NOW);
    expect(profile.months).toEqual(["2026-11"]);
    expect(profile.averages).toEqual({ income: 1_200, expense: 0, net: 0, fixed: 0, variable: 0, special: 0 });
  });

  it("データが無い場合はゼロで返す", () => {
    const profile = buildBaselineProfile(null, [null, monthlyRow("2026-12")], NOW);
    expect(profile.months).toEqual([]);
    expect(profile.averages).toEqual({ income: 0, expense: 0, net: 0, fixed: 0, variable: 0, special: 0 });
    expect(profile.fixedFaces).toEqual([]);
    expect(profile.variableFaces).toEqual([]);
    expect(profile.specialFaces).toEqual([]);
    expect(profile.incomeFaces).toEqual([]);
  });
});

describe("buildMonthFaces", () => {
  const baseline = buildBaselineProfile(cashFlow, monthlyData, NOW);

  it("その月の実額に「いつも」（月平均）と差を並べて返す", () => {
    const faces = buildMonthFaces(cashFlow, "2026-11", baseline);
    expect(faces.incomeFaces).toEqual([
      { label: "収入/給与", large: "収入", small: "給与", monthYen: 900_000, averageYen: 141_667, diffYen: 758_333 },
    ]);
    expect(faces.fixedFaces).toEqual([
      { label: "住宅/ローン返済", large: "住宅", small: "ローン返済", monthYen: 61_000, averageYen: 55_917, diffYen: 5_083 },
      { label: "食費/食料品", large: "食費", small: "食料品", monthYen: 10_000, averageYen: 2_500, diffYen: 7_500 },
      { label: "保険/医療保険", large: "保険", small: "医療保険", monthYen: 4_000, averageYen: 3_667, diffYen: 333 },
      { label: "水道・光熱費", large: "水道・光熱費", small: "", monthYen: 0, averageYen: 750, diffYen: -750 },
      { label: "通信費/情報サービス", large: "通信費", small: "情報サービス", monthYen: 0, averageYen: 83, diffYen: -83 },
    ]);
    expect(faces.variableFaces).toEqual([
      { label: "交通費/電車", large: "交通費", small: "電車", monthYen: 5_000, averageYen: 417, diffYen: 4_583 },
    ]);
  });

  it("基準にあってその月に無い顔ぶれは実額0で含める", () => {
    const faces = buildMonthFaces(cashFlow, "2026-11", baseline);
    expect(faces.specialFaces).toEqual([
      { label: "特別な支出/家具・家電", large: "特別な支出", small: "家具・家電", monthYen: 0, averageYen: 8_333, diffYen: -8_333 },
      { label: "特別な支出/その他特別な支出", large: "特別な支出", small: "その他特別な支出", monthYen: 0, averageYen: 4_167, diffYen: -4_167 },
    ]);
  });

  it("特別な支出のある月は実額で返す（除外と振替は含めない）", () => {
    const faces = buildMonthFaces(cashFlow, "2026-03", baseline);
    expect(faces.specialFaces[0]).toEqual({
      label: "特別な支出/家具・家電", large: "特別な支出", small: "家具・家電",
      monthYen: 100_000, averageYen: 8_333, diffYen: 91_667,
    });
  });

  it("基準が無い場合は平均を0として、その月の分だけ返す", () => {
    const faces = buildMonthFaces(cashFlow, "2026-11", null);
    expect(faces.fixedFaces).toEqual([
      { label: "住宅/ローン返済", large: "住宅", small: "ローン返済", monthYen: 61_000, averageYen: 0, diffYen: 61_000 },
      { label: "食費/食料品", large: "食費", small: "食料品", monthYen: 10_000, averageYen: 0, diffYen: 10_000 },
      { label: "保険/医療保険", large: "保険", small: "医療保険", monthYen: 4_000, averageYen: 0, diffYen: 4_000 },
    ]);
    expect(faces.specialFaces).toEqual([]);
  });

  it("金額の無い明細は0として扱う（顔ぶれに金額を足さない）", () => {
    const faces = buildMonthFaces([entry("2026-11-05", undefined, "住宅/ローン返済")], "2026-11", null);
    expect(faces.fixedFaces).toEqual([
      { label: "住宅/ローン返済", large: "住宅", small: "ローン返済", monthYen: 0, averageYen: 0, diffYen: 0 },
    ]);
    expect(faces.incomeFaces).toEqual([]);
  });

  it("明細が無い場合は基準の顔ぶれが実額0で返る", () => {
    const faces = buildMonthFaces(undefined, "2026-11", baseline);
    expect(faces.incomeFaces).toEqual([
      { label: "収入/給与", large: "収入", small: "給与", monthYen: 0, averageYen: 141_667, diffYen: -141_667 },
    ]);
    const empty = buildMonthFaces(undefined, "2026-11", null);
    expect(empty).toEqual({ incomeFaces: [], fixedFaces: [], variableFaces: [], specialFaces: [] });
  });
});

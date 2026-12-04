import { describe, expect, it } from "vitest";
import {
  buildLivingCostCard,
  listSpecialExpenses,
  livingCostOfMonthWithMonthly,
} from "./livingCost";

const item = (date, amount, category, name = "支出") => ({
  date,
  amount,
  category,
  name,
  isTransfer: false,
});

describe("buildLivingCostCard", () => {
  it("超過したカテゴリを超過額の大きい順に並べる", () => {
    const cashFlow = [];
    // 直近12か月のうち先月以外は小さく、先月だけ両カテゴリが跳ねる。
    for (let m = 1; m <= 11; m++) {
      const month = `2026-${String(m).padStart(2, "0")}`;
      if (month === "2026-11") continue;
      cashFlow.push(item(`${month}-05`, -12000, "食費/外食"));
      cashFlow.push(item(`${month}-06`, -6000, "交通費/電車"));
    }
    // 2025年12月分（窓の端）も含める。
    cashFlow.push(item("2025-12-05", -12000, "食費/外食"));
    cashFlow.push(item("2025-12-06", -6000, "交通費/電車"));
    cashFlow.push(item("2026-11-05", -36000, "食費/外食"));
    cashFlow.push(item("2026-11-06", -33000, "交通費/電車"));

    const card = buildLivingCostCard(cashFlow, new Date(2026, 11, 15));
    expect(card.status).toBe("attention");
    expect(card.lastMonth).toEqual({ month: "2026-11", amountYen: 69000 });
    expect(card.topCategories.map((c) => c.label)).toEqual(["交通費", "食費"]);
    expect(card.topCategories[0].excessYen).toBeGreaterThan(card.topCategories[1].excessYen);
  });
});

describe("livingCostOfMonthWithMonthly", () => {
  it("明細が無い月はサーバー集計を使う（数値化できない値は0）", () => {
    const result = livingCostOfMonthWithMonthly([], "2026-10", [
      null,
      { month: "2026-10", byCategory: { 食費: 10000, 交通費: "abc" } },
    ]);
    expect(result.total).toBe(10000);
    expect(result.byLargeCategory).toEqual({ 食費: 10000, 交通費: "abc" });
  });

  it("集計にカテゴリ内訳が無い月は0として扱う", () => {
    const result = livingCostOfMonthWithMonthly([], "2026-10", [{ month: "2026-10" }]);
    expect(result).toEqual({ total: 0, byLargeCategory: {} });
  });

  it("集計自体が無い場合は明細側（空）にフォールバックする", () => {
    const result = livingCostOfMonthWithMonthly([], "2026-10", null);
    expect(result).toEqual({ total: 0, byLargeCategory: {} });
  });
});

describe("buildLivingCostCard（データなし）", () => {
  it("平均が0なら status は ok でカテゴリも空", () => {
    const card = buildLivingCostCard([], new Date(2026, 11, 15));
    expect(card.status).toBe("ok");
    expect(card.averageYen).toBe(0);
    expect(card.topCategories).toEqual([]);
  });
});

describe("listSpecialExpenses", () => {
  it("特別な支出だけを日付の新しい順に返す", () => {
    const cashFlow = [
      item("2026-11-03", -5000, "特別な支出/旅行", "旅費"),
      item("2026-11-20", -8000, "特別な支出/家電", "家電"),
      item("2026-11-10", -3000, "食費/外食", "外食"),
      { ...item("2026-11-15", -9999, "特別な支出/その他", "振替"), isTransfer: true },
    ];
    const result = listSpecialExpenses(cashFlow, "2026-11");
    expect(result.map((r) => r.name)).toEqual(["家電", "旅費"]);
    expect(result[0].amountYen).toBe(8000);
  });
});

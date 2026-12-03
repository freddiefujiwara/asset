import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  estimateMonthlyExpenses,
  estimateMonthlyIncome,
  estimateIncomeSplit,
  getPast12MonthSummary,
} from "./past12MonthSummary";

describe("past12MonthSummary", () => {
  describe("estimateMonthlyExpenses", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-03-15T09:00:00+09:00"));
    });

    afterEach(() => {
      vi.useRealTimers();
    });
    it("calculates average monthly expenses and breakdown", () => {
      // Past 12 months from 2026-03: 2026-02 back to 2025-03
      const cashFlow = [
        { date: "2026-02-01", amount: -100, isTransfer: false, category: "Food" },
        { date: "2026-02-02", amount: -200, isTransfer: false, category: "Housing" },
        { date: "2026-01-01", amount: -300, isTransfer: false, category: "Food" },
        { date: "2026-01-02", amount: -400, isTransfer: false, category: "Housing" },
      ];
      // Total: 1000. Divided by 12 = 83.
      const result = estimateMonthlyExpenses(cashFlow);
      expect(result.total).toBe(83);
      expect(result.breakdown).toContainEqual({ name: "Food", amount: 33 }); // 400 / 12
      expect(result.breakdown).toContainEqual({ name: "Housing", amount: 50 }); // 600 / 12
    });

    it("excludes special expenses and returns them separately", () => {
      const cashFlow = [
        { date: "2026-02-01", amount: -1000, isTransfer: false, category: "特別な支出/旅行" },
        { date: "2026-02-01", amount: -500, isTransfer: false, category: "Food" },
      ];
      const result = estimateMonthlyExpenses(cashFlow);
      expect(result.total).toBe(42); // 500 / 12
      expect(result.averageSpecial).toBe(83); // 1000 / 12
    });

    it("handles transfers, income, and missing categories", () => {
      const cashFlow = [
        { date: "2026-02-01", amount: 1000, isTransfer: false, category: "Income" },
        { date: "2026-02-01", amount: -100, isTransfer: true, category: "Transfer" },
        { date: "2026-02-01", amount: -500, isTransfer: false, category: "" }, // should be 未分類
      ];
      const result = estimateMonthlyExpenses(cashFlow);
      expect(result.total).toBe(42); // 500 / 12
      expect(result.breakdown).toContainEqual({ name: "未分類", amount: 42 });
    });

    it("excludes Cash and Card categories", () => {
      const cashFlow = [
        { date: "2026-02-01", amount: -1000, isTransfer: false, category: "Food" },
        { date: "2026-02-01", amount: -500, isTransfer: false, category: "現金・カード/現金引き出し" },
        { date: "2026-02-01", amount: -300, isTransfer: false, category: "カード/支払い" },
      ];
      const result = estimateMonthlyExpenses(cashFlow);
      expect(result.total).toBe(83); // 1000 / 12
      expect(result.breakdown).toHaveLength(1);
      expect(result.breakdown[0].name).toBe("Food");
    });


    it("uses previous 12 calendar months and excludes current month", () => {
      vi.setSystemTime(new Date("2026-06-15T09:00:00+09:00"));
      // Past 12: 2026-05 back to 2025-06

      const cashFlow = [
        { date: "2026-06-01", amount: -10000, isTransfer: false, category: "Food" }, // current month excluded
        { date: "2026-05-01", amount: -100, isTransfer: false, category: "Food" },
        { date: "2026-04-01", amount: -100, isTransfer: false, category: "Food" },
        { date: "2026-03-01", amount: -100, isTransfer: false, category: "Food" },
        { date: "2026-02-01", amount: -100, isTransfer: false, category: "Food" },
        { date: "2026-01-01", amount: -100, isTransfer: false, category: "Food" },
        { date: "2025-12-01", amount: -100, isTransfer: false, category: "Food" },
        { date: "2025-11-01", amount: -100, isTransfer: false, category: "Food" },
        { date: "2025-10-01", amount: -100, isTransfer: false, category: "Food" },
        { date: "2025-09-01", amount: -100, isTransfer: false, category: "Food" },
        { date: "2025-08-01", amount: -100, isTransfer: false, category: "Food" },
        { date: "2025-07-01", amount: -100, isTransfer: false, category: "Food" },
        { date: "2025-06-01", amount: -100, isTransfer: false, category: "Food" },
        { date: "2025-05-01", amount: -100, isTransfer: false, category: "Food" }, // beyond 12 months excluded
      ];

      const result = estimateMonthlyExpenses(cashFlow);
      expect(result.total).toBe(100); // 1200 / 12
      expect(result.monthCount).toBe(12);
    });

    it("returns zeros for empty cash flow", () => {
      const result = estimateMonthlyExpenses([]);
      expect(result.total).toBe(0);
      expect(result.breakdown).toEqual([]);
    });

    it("handles missing date in expenses for coverage", () => {
      const cashFlow = [{ date: null, amount: -100, isTransfer: false, category: "Food" }];
      const result = estimateMonthlyExpenses(cashFlow);
      expect(result.total).toBe(0);
    });
  });

  describe("estimateMonthlyIncome", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-03-15T09:00:00+09:00"));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("handles missing date for coverage", () => {
        expect(estimateMonthlyIncome([{ date: null, amount: 100, isTransfer: false }])).toBe(0);
    });

    it("calculates average monthly income excluding current month and transfers", () => {
      const cashFlow = [
        { date: "2026-03-01", amount: 300000, isTransfer: false, category: "収入/給与" }, // current excluded
        { date: "2026-02-01", amount: 300000, isTransfer: false, category: "収入/給与" },
        { date: "2026-01-01", amount: 300000, isTransfer: false, category: "収入/給与" },
        { date: "2025-12-01", amount: 300000, isTransfer: false, category: "収入/給与" },
        { date: "2025-11-01", amount: 300000, isTransfer: false, category: "収入/給与" },
        { date: "2025-10-01", amount: 300000, isTransfer: false, category: "収入/給与" },
        { date: "2026-02-10", amount: 10000, isTransfer: true, category: "振替" }, // excluded
        { date: "2026-02-20", amount: -5000, isTransfer: false, category: "返金" }, // excluded
      ];
      expect(estimateMonthlyIncome(cashFlow)).toBe(125000); // 1.5M / 12
    });
  });

  describe("estimateIncomeSplit", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-03-15T09:00:00+09:00"));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("splits regular monthly income and bonus annualized amount based on peak month of total income", () => {
      const cashFlow = [
        { date: "2026-03-01", amount: 300000, isTransfer: false, category: "収入/給与" }, // current month excluded
        { date: "2026-02-01", amount: 300000, isTransfer: false, category: "収入/給与" },
        { date: "2026-02-15", amount: 500000, isTransfer: false, category: "収入/一時所得" },
        { date: "2026-01-01", amount: 300000, isTransfer: false, category: "収入/給与" },
        { date: "2026-01-15", amount: 100000, isTransfer: false, category: "収入/一時所得" },
        { date: "2025-12-01", amount: 300000, isTransfer: false, category: "収入/給与" },
        { date: "2025-11-01", amount: 300000, isTransfer: false, category: "収入/給与" },
        { date: "2025-10-01", amount: 300000, isTransfer: false, category: "収入/給与" },
      ];

      // Months total income:
      // 2026-02: 300k + 500k = 800k (Peak)
      // 2026-01: 300k + 100k = 400k
      // Others: 300k
      // Peak month is 2026-02. 収入/一時所得 in peak: 500k.
      // bonusAnnual = 500k * 2 = 1,000,000.
      // regularMonthly = 1.5M / 12 = 125,000.

      const result = estimateIncomeSplit(cashFlow);
      expect(result.regularMonthly).toBe(125000);
      expect(result.bonusAnnual).toBe(1000000);
      expect(result.monthlyTotal).toBe(125000 + 1000000 / 12);
      expect(result.regularBreakdown).toContainEqual({ name: "収入/給与", amount: 125000 });
      expect(result.bonusBreakdown[0].name).toContain("2026-02ピーク x2");
      expect(result.bonusBreakdown[0].amount).toBe(1000000);
      expect(result.monthCount).toBe(12);
    });

    it("counts other income categories toward monthly totals but not regular or bonus", () => {
      const cashFlow = [
        { date: "2026-02-01", amount: 300000, isTransfer: false, category: "収入/給与" },
        { date: "2026-02-10", amount: 50000, isTransfer: false, category: "収入/その他" },
      ];
      const result = estimateIncomeSplit(cashFlow);
      expect(result.regularMonthly).toBe(25000);
      expect(result.bonusAnnual).toBe(0);
    });

    it("handles edge cases for coverage in income split", () => {
      const cashFlow = [
        { date: "2026-02-01", amount: 100, isTransfer: true, category: "収入/給与" }, // transfer excluded
        { date: "2026-02-01", amount: -100, isTransfer: false, category: "収入/給与" }, // amount <= 0 excluded
        { date: "2026-02-01", amount: 100, isTransfer: false }, // category missing
        { date: "2026-02-01", amount: 100, isTransfer: false, category: "その他" }, // category doesn't start with 収入/
        { date: "2026-03-01", amount: 100, isTransfer: false, category: "収入/給与" }, // current month excluded
        { date: null, amount: 100, isTransfer: false, category: "収入/給与" }, // missing date excluded
      ];
      const result = estimateIncomeSplit(cashFlow);
      expect(result.regularMonthly).toBe(0);
      expect(result.bonusAnnual).toBe(0);
    });
  });

  describe("getPast12MonthSummary", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-03-15T09:00:00+09:00"));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("aggregates expenses and income into a combined summary object", () => {
      const cashFlow = [
        { date: "2026-02-01", amount: -1000, isTransfer: false, category: "食費/外食" }, // variable
        { date: "2026-02-01", amount: -500, isTransfer: false, category: "住宅/ローン返済" }, // fixed
        { date: "2026-02-01", amount: 300000, isTransfer: false, category: "収入/給与" },
        { date: "2026-02-15", amount: 100000, isTransfer: false, category: "収入/一時所得" },
      ];

      const result = getPast12MonthSummary(cashFlow);
      expect(result.monthlyLivingExpenses.average).toBe(125); // 1500 / 12
      expect(result.avgFixedMonthly).toBe(42); // 500 / 12
      expect(result.avgVariableMonthly).toBe(83); // 1000 / 12
      expect(result.monthlyRegularIncome.average).toBe(25000); // 300,000 / 12
      expect(result.annualBonus.average).toBe(200000); // 100,000 * 2
      expect(result.monthCount).toBe(12);
      expect(result.monthlyLivingExpenses.breakdown).toHaveLength(2);
      expect(result.monthlyLivingExpenses.averageSpecial).toBe(0);
    });

    it("includes special expenses average in the summary", () => {
      const cashFlow = [
        { date: "2026-02-01", amount: -5000, isTransfer: false, category: "特別な支出/旅行" },
      ];
      const result = getPast12MonthSummary(cashFlow);
      expect(result.monthlyLivingExpenses.averageSpecial).toBe(417); // 5000 / 12
    });
  });

});

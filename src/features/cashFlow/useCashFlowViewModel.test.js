import { ref } from "vue";
import { describe, expect, it, vi, beforeEach } from "vitest";

const dataRef = ref(null);
const rawResponseRef = ref(null);

vi.mock("@/composables/usePortfolioData", () => ({
  usePortfolioData: () => ({ data: dataRef, loading: ref(false), error: ref(null), rawResponse: rawResponseRef }),
}));

import { useCashFlowViewModel } from "@/features/cashFlow/useCashFlowViewModel";

describe("useCashFlowViewModel", () => {
  beforeEach(() => {
    dataRef.value = {
      cashFlow: [
        { date: "2025-01-01", amount: -1000, isTransfer: false, category: "食費", kind: "variable", type: "variable", largeCategory: "生活", smallCategory: "食費", name: "a" },
        { date: "2025-01-02", amount: 2000, isTransfer: false, category: "給与", kind: "income", type: "income", largeCategory: "収入", smallCategory: "給与", name: "b" },
      ],
    };
    rawResponseRef.value = { data: { mfcf: [{ date: "2025-01-01" }], any: 1 } };
  });

  it("provides filtered table and kpis", () => {
    const vm = useCashFlowViewModel();
    expect(vm.filteredCashFlow.value.length).toBeGreaterThan(0);
    expect(vm.kpis.value).toHaveProperty("income");
  });

  it("limits the listed rows to the most recent 12 months", () => {
    const cashFlow = [];
    for (let i = 0; i < 15; i++) {
      const year = i < 12 ? "2024" : "2025";
      const m = String((i % 12) + 1).padStart(2, "0");
      cashFlow.push({ date: `${year}-${m}-15`, amount: 1000, isTransfer: false, category: "給与", name: "x" });
    }
    dataRef.value = { cashFlow };
    const vm = useCashFlowViewModel();
    expect(vm.uniqueMonths.value).toHaveLength(12);
    expect(vm.uniqueMonths.value).not.toContain("2024-01");
    expect(vm.uniqueMonths.value).not.toContain("2024-03");
    expect(vm.uniqueMonths.value).toContain("2024-04");
    expect(vm.uniqueMonths.value).toContain("2025-03");
    expect(vm.filteredCashFlow.value).toHaveLength(12);
  });

  it("limits the monthly data to the most recent 12 months", () => {
    const cashFlow = [];
    for (let i = 0; i < 15; i++) {
      const month = String(i + 1).padStart(2, "0");
      const year = i < 12 ? "2024" : "2025";
      const m = i < 12 ? month : String(i - 11).padStart(2, "0");
      cashFlow.push({ date: `${year}-${m}-15`, amount: 1000, isTransfer: false, category: "給与", name: "x" });
    }
    dataRef.value = { cashFlow };
    const vm = useCashFlowViewModel();
    expect(vm.monthlyData.value).toHaveLength(12);
    expect(vm.monthlyData.value[0].month).toBe("2024-04");
    expect(vm.monthlyData.value[11].month).toBe("2025-03");
  });

  it("handles category jump to detail and mfcf export", () => {
    const vm = useCashFlowViewModel();
    expect(vm.selectedMonth.value).toBe("2025-01");
    vm.openDetail({ month: "2025-01", largeCategory: "生活" });
    expect(vm.activeTab.value).toBe("detail");
    expect(vm.largeCategoryFilter.value).toBe("生活");
    expect(vm.monthTotals.value.income).toBe(2000);
    expect(vm.getMonthlyMfcfJson("2025-01")).toContain("2025-01-01");
  });

  it("opens detail from a baseline face or a month difference", () => {
    const vm = useCashFlowViewModel();
    vm.openDetail({ largeCategory: "住宅", smallCategory: "ローン返済" });
    expect(vm.activeTab.value).toBe("detail");
    expect(vm.monthFilter.value).toBe("");
    expect(vm.largeCategoryFilter.value).toBe("住宅");
    expect(vm.smallCategoryFilter.value).toBe("ローン返済");
    vm.openDetail({ month: "2025-01", largeCategory: "食費" });
    expect(vm.monthFilter.value).toBe("2025-01");
    expect(vm.smallCategoryFilter.value).toBe("");
    vm.openDetail();
    expect(vm.largeCategoryFilter.value).toBe("");
  });

  it("jumpToDetail remembers the monthly context and backToMonthly restores it", () => {
    const vm = useCashFlowViewModel();
    vm.selectedMonth.value = "2025-01";
    vm.jumpToDetail({ month: "2025-01", largeCategory: "食費" }, 432);
    expect(vm.activeTab.value).toBe("detail");
    expect(vm.detailReturn.value).toEqual({ month: "2025-01", scrollY: 432 });
    vm.selectedMonth.value = "2025-02";
    const scrollY = vm.backToMonthly();
    expect(vm.activeTab.value).toBe("monthly");
    expect(vm.selectedMonth.value).toBe("2025-01");
    expect(scrollY).toBe(432);
  });

  it("backToMonthly without a jump returns null scroll", () => {
    const vm = useCashFlowViewModel();
    expect(vm.backToMonthly()).toBeNull();
    expect(vm.activeTab.value).toBe("monthly");
  });

  it("builds the baseline profile, the month totals and the month faces", () => {
    const vm = useCashFlowViewModel();
    expect(vm.baselineProfile.value).toHaveProperty("averages");
    expect(vm.baselineProfile.value).toHaveProperty("fixedFaces");
    expect(vm.monthTotals.value).toEqual({
      income: 2000, expense: 1000, net: 1000, fixed: 0, variable: 1000, special: 0,
    });
    expect(vm.monthFaces.value.incomeFaces[0]).toMatchObject({ monthYen: 2000, averageYen: 2000, diffYen: 0 });
    expect(vm.monthFaces.value.variableFaces[0]).toMatchObject({ monthYen: 1000 });
    expect(vm.isCurrentMonth.value).toBe(false);
  });

  it("returns zero totals for a month without rows", () => {
    const vm = useCashFlowViewModel();
    vm.selectedMonth.value = "1999-01";
    expect(vm.monthTotals.value).toEqual({
      income: 0, expense: 0, net: 0, fixed: 0, variable: 0, special: 0,
    });
  });

  it("flags the real current month as current", () => {
    const vm = useCashFlowViewModel();
    const now = new Date();
    vm.selectedMonth.value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    expect(vm.isCurrentMonth.value).toBe(true);
  });

  it("moves between months with prev/next navigation", () => {
    const cashFlow = [];
    for (let i = 0; i < 15; i++) {
      const year = i < 12 ? "2024" : "2025";
      const m = String((i % 12) + 1).padStart(2, "0");
      cashFlow.push({ date: `${year}-${m}-15`, amount: 1000, isTransfer: false, category: "給与", name: "x" });
    }
    dataRef.value = { cashFlow };
    const vm = useCashFlowViewModel();
    expect(vm.selectedMonth.value).toBe("2025-03");
    expect(vm.canGoNextMonth.value).toBe(false);
    expect(vm.canGoPrevMonth.value).toBe(true);
    vm.goNextMonth();
    expect(vm.selectedMonth.value).toBe("2025-03");
    vm.goPrevMonth();
    expect(vm.selectedMonth.value).toBe("2025-02");
    expect(vm.canGoNextMonth.value).toBe(true);
    vm.goNextMonth();
    expect(vm.selectedMonth.value).toBe("2025-03");
    // 一番古い月まで戻ると、それ以上は戻れない。
    for (let i = 0; i < 20; i++) vm.goPrevMonth();
    expect(vm.selectedMonth.value).toBe("2024-04");
    expect(vm.canGoPrevMonth.value).toBe(false);
  });

  it("limits copy target months to the displayed 12 months and returns all when fewer", () => {
    dataRef.value = {
      cashFlow: [
        { date: "2025-08-01", amount: 1 },
        { date: "2025-07-01", amount: 1 },
        { date: "2025-06-01", amount: 1 },
        { date: "2025-05-01", amount: 1 },
        { date: "2025-04-01", amount: 1 },
        { date: "2025-03-01", amount: 1 },
        { date: "2025-02-01", amount: 1 },
        { date: "2025-01-01", amount: 1 },
        { date: "2024-12-01", amount: 1 },
        { date: "2024-11-01", amount: 1 },
        { date: "2024-10-01", amount: 1 },
        { date: "2024-09-01", amount: 1 },
        { date: "2024-08-01", amount: 1 },
        { date: "2024-07-01", amount: 1 },
      ],
    };

    const vm = useCashFlowViewModel();
    expect(vm.copyTargetMonths.value).toEqual([
      "2025-08",
      "2025-07",
      "2025-06",
      "2025-05",
      "2025-04",
      "2025-03",
      "2025-02",
      "2025-01",
      "2024-12",
      "2024-11",
      "2024-10",
      "2024-09",
    ]);

    dataRef.value = {
      cashFlow: [
        { date: "2025-05-01", amount: 1 },
        { date: "2025-04-01", amount: 1 },
        { date: "2025-03-01", amount: 1 },
        { date: "2025-02-01", amount: 1 },
        { date: "2025-01-01", amount: 1 },
      ],
    };
    expect(vm.copyTargetMonths.value).toEqual(["2025-05", "2025-04", "2025-03", "2025-02", "2025-01"]);
  });
});

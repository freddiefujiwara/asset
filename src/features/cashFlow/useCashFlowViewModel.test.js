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

  it("limits the chart data to the most recent 12 months", () => {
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
    expect(vm.recentMonthlyData.value).toHaveLength(12);
    expect(vm.recentMonthlyData.value[0].month).toBe("2024-04");
    expect(vm.recentMonthlyData.value[11].month).toBe("2025-03");
  });

  it("handles review category jump to detail and mfcf export", () => {
    const vm = useCashFlowViewModel();
    expect(vm.selectedMonth.value).toBe("2025-01");
    vm.showReviewCategory("生活");
    expect(vm.activeTab.value).toBe("detail");
    expect(vm.largeCategoryFilter.value).toBe("生活");
    expect(vm.monthKpis.value.income).toBe(2000);
    expect(vm.getMonthlyMfcfJson("2025-01")).toContain("2025-01-01");
  });

  it("opens detail from a baseline face or a month difference", () => {
    const vm = useCashFlowViewModel();
    vm.openDetail({ largeCategory: "住宅", smallCategory: "ローン返済" });
    expect(vm.activeTab.value).toBe("detail");
    expect(vm.monthFilter.value).toBe("");
    expect(vm.largeCategoryFilter.value).toBe("住宅");
    expect(vm.smallCategoryFilter.value).toBe("ローン返済");
    // 飛んだ先では金額の大きい支出が上に来る並びになる。
    expect(vm.sortKey.value).toBe("amount");
    expect(vm.sortOrder.value).toBe("asc");
    vm.openDetail({ month: "2025-01", largeCategory: "食費" });
    expect(vm.monthFilter.value).toBe("2025-01");
    expect(vm.smallCategoryFilter.value).toBe("");
    vm.openDetail();
    expect(vm.largeCategoryFilter.value).toBe("");
  });

  it("openDrill collects a month's entries for the diff anchor, largest first", () => {
    dataRef.value = {
      cashFlow: [
        { date: "2025-01-05", amount: -3000, isTransfer: false, category: "食費/食料品", name: "big" },
        { date: "2025-01-06", amount: -1000, isTransfer: false, category: "食費/食料品", name: "small" },
        { date: "2025-01-07", amount: -9000, isTransfer: false, category: "交通費/電車", name: "other" },
        { date: "2025-02-01", amount: -5000, isTransfer: false, category: "食費/食料品", name: "feb" },
      ],
    };
    const vm = useCashFlowViewModel();
    vm.openDrill({ anchor: "diff", month: "2025-01", largeCategory: "食費", averageYen: 1500 });
    expect(vm.drill.value.entries.map((entry) => entry.name)).toEqual(["big", "small"]);
    expect(vm.drill.value.totalYen).toBe(4000);
    expect(vm.drill.value.averageYen).toBe(1500);
    vm.closeDrill();
    expect(vm.drill.value).toBeNull();
  });

  it("openDrill without a month uses the baseline window and expenses only", () => {
    // 「いつも」の窓は実当月を除くため、当月分と入金は対象外になる。
    const now = new Date();
    const monthKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    const currentMonth = monthKey(now);
    const pastMonth = monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 1));
    dataRef.value = {
      cashFlow: [
        { date: `${pastMonth}-05`, amount: -3000, isTransfer: false, category: "住宅/ローン返済", name: "past" },
        { date: `${pastMonth}-06`, amount: 3000, isTransfer: false, category: "住宅/ローン返済", name: "refund" },
        { date: `${currentMonth}-05`, amount: -3000, isTransfer: false, category: "住宅/ローン返済", name: "current" },
      ],
    };
    const vm = useCashFlowViewModel();
    vm.openDrill({ anchor: "baseline", largeCategory: "住宅", smallCategory: "ローン返済" });
    expect(vm.drill.value.entries.map((entry) => entry.name)).toEqual(["past"]);
    expect(vm.drill.value.totalYen).toBe(3000);
  });

  it("sorts the jumped-to detail by amount so the biggest expense comes first", () => {
    dataRef.value = {
      cashFlow: [
        { date: "2025-01-05", amount: -1000, isTransfer: false, category: "食費/食料品", name: "small" },
        { date: "2025-01-06", amount: -9000, isTransfer: false, category: "食費/食料品", name: "big" },
        { date: "2025-01-07", amount: -3000, isTransfer: false, category: "食費/食料品", name: "mid" },
      ],
    };
    const vm = useCashFlowViewModel();
    vm.openDetail({ month: "2025-01", largeCategory: "食費" });
    expect(vm.filteredCashFlow.value.map((row) => row.name)).toEqual(["big", "mid", "small"]);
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

  it("builds the baseline profile and the month comparison", () => {
    const vm = useCashFlowViewModel();
    expect(vm.baselineProfile.value).toHaveProperty("averages");
    expect(vm.baselineProfile.value).toHaveProperty("fixedFaces");
    expect(vm.baselineProfile.value).toHaveProperty("rhythm");
    expect(vm.monthComparison.value?.month).toBe("2025-01");
    expect(vm.monthComparison.value?.income).toBe(2000);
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

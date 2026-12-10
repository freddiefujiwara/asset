import { effectScope, nextTick, reactive, ref } from "vue";
import { describe, expect, it, vi, beforeEach } from "vitest";

const dataRef = ref(null);
const rawResponseRef = ref(null);
const incomeRef = ref([]);

vi.mock("@/composables/usePortfolioData", () => ({
  usePortfolioData: () => ({
    data: dataRef,
    loading: ref(false),
    error: ref(null),
    rawResponse: rawResponseRef,
    store: {
      get income() {
        return incomeRef.value;
      },
      incomeLoading: false,
      fetchIncome: () => {},
      ensureFullData: () => {},
    },
  }),
}));

const routeRef = reactive({ fullPath: "/cash-flow", path: "/cash-flow", hash: "" });
const replace = vi.fn();
const push = vi.fn();
const back = vi.fn();

vi.mock("vue-router", () => ({
  useRoute: () => routeRef,
  useRouter: () => ({ replace, push, back }),
}));

import { useCashFlowViewModel } from "@/features/cashFlow/useCashFlowViewModel";

// VM は URL 同期の watch を持つため、テストごとに effect scope で
// 生成し、次のテストに watch が残らないようにする。
const scopes = [];
const createVm = () => {
  const scope = effectScope();
  scopes.push(scope);
  return scope.run(() => useCashFlowViewModel());
};

describe("useCashFlowViewModel", () => {
  beforeEach(() => {
    while (scopes.length) {
      scopes.pop().stop();
    }
    routeRef.fullPath = "/cash-flow";
    routeRef.hash = "";
    replace.mockClear();
    push.mockClear();
    back.mockClear();
    incomeRef.value = [];
    dataRef.value = {
      cashFlow: [
        { date: "2025-01-01", amount: -1000, isTransfer: false, category: "食費", kind: "variable", type: "variable", largeCategory: "生活", smallCategory: "食費", name: "a" },
        { date: "2025-01-02", amount: 2000, isTransfer: false, category: "給与", kind: "income", type: "income", largeCategory: "収入", smallCategory: "給与", name: "b" },
      ],
    };
    rawResponseRef.value = { data: { mfcf: [{ date: "2025-01-01" }], any: 1 } };
  });

  it("provides filtered table and kpis", () => {
    const vm = createVm();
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
    const vm = createVm();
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
    const vm = createVm();
    expect(vm.monthlyData.value).toHaveLength(12);
    expect(vm.monthlyData.value[0].month).toBe("2024-04");
    expect(vm.monthlyData.value[11].month).toBe("2025-03");
  });

  it("handles detail filters and mfcf export", () => {
    const vm = createVm();
    expect(vm.selectedMonth.value).toBe("2025-01");
    vm.activeTab.value = "detail";
    vm.monthFilter.value = "2025-01";
    vm.largeCategoryFilter.value = "生活";
    expect(vm.activeTab.value).toBe("detail");
    expect(vm.largeCategoryFilter.value).toBe("生活");
    expect(vm.monthTotals.value.income).toBe(2000);
    expect(vm.getMonthlyMfcfJson("2025-01")).toContain("2025-01-01");
  });

  it("backToMonthly pushes the monthly URL of the detail month", () => {
    routeRef.fullPath = "/cash-flow/detail/202501/all/date-desc";
    const vm = createVm();
    expect(vm.activeTab.value).toBe("detail");
    vm.backToMonthly();
    expect(back).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith(expect.objectContaining({ path: "/cash-flow/202501" }));
  });

  it("restores the monthly state from the URL", () => {
    routeRef.fullPath = "/cash-flow/202501";
    const vm = createVm();
    expect(vm.activeTab.value).toBe("monthly");
    expect(vm.selectedMonth.value).toBe("2025-01");
  });

  it("restores the yearly tab from the URL", () => {
    routeRef.fullPath = "/cash-flow/yearly";
    const vm = createVm();
    expect(vm.activeTab.value).toBe("yearly");
  });

  it("restores detail filters and sort from the URL", () => {
    routeRef.fullPath = `/cash-flow/detail/202501/t:fixed+l:${encodeURIComponent("生活")}+s:${encodeURIComponent("食費")}+q:${encodeURIComponent("カレー")}+x/amount-asc`;
    const vm = createVm();
    expect(vm.activeTab.value).toBe("detail");
    expect(vm.monthFilter.value).toBe("2025-01");
    expect(vm.typeFilter.value).toBe("fixed");
    expect(vm.largeCategoryFilter.value).toBe("生活");
    expect(vm.smallCategoryFilter.value).toBe("食費");
    expect(vm.searchFilter.value).toBe("カレー");
    expect(vm.includeTransfers.value).toBe(false);
    expect(vm.sortKey.value).toBe("amount");
    expect(vm.sortOrder.value).toBe("asc");
  });

  it("restores the plain detail view from the bare detail URL", () => {
    routeRef.fullPath = "/cash-flow/detail";
    const vm = createVm();
    expect(vm.activeTab.value).toBe("detail");
    expect(vm.monthFilter.value).toBe("");
    expect(vm.largeCategoryFilter.value).toBe("");
    expect(vm.sortKey.value).toBe("date");
    expect(vm.sortOrder.value).toBe("desc");
    expect(vm.includeTransfers.value).toBe(true);
  });

  it("openMonthlyTab always starts from the latest month", async () => {
    dataRef.value = {
      cashFlow: [],
      cashFlowMonthly: [
        { month: "2025-01", income: 0, fixed: 0, variable: 0, special: 0, categories: {} },
        { month: "2025-02", income: 0, fixed: 0, variable: 0, special: 0, categories: {} },
      ],
    };
    const vm = createVm();
    vm.selectedMonth.value = "2025-01";
    vm.activeTab.value = "yearly";
    await nextTick();
    replace.mockClear();
    vm.openMonthlyTab();
    expect(vm.activeTab.value).toBe("monthly");
    expect(vm.selectedMonth.value).toBe("2025-02");
    await nextTick();
    expect(replace).toHaveBeenCalledWith(
      expect.objectContaining({ path: "/cash-flow/202502" }),
    );
  });

  it("monthDetails follows the selected month", () => {
    dataRef.value = {
      cashFlow: [],
      cashFlowMonthly: [
        { month: "2025-01", income: 0, fixed: 100, variable: 0, special: 0, categories: { fixed: { "住宅/ローン返済": 100 } } },
        { month: "2025-02", income: 0, fixed: 300, variable: 0, special: 0, categories: { fixed: { "住宅/ローン返済": 300 } } },
      ],
    };
    const vm = createVm();
    vm.selectedMonth.value = "2025-02";
    // 「いつも」の窓は当月を除く直近12か月で、この2か月とも含む。平均は (100+300)/2。
    expect(vm.monthDetails.value.fixed).toEqual([
      { label: "住宅/ローン返済", monthYen: 300, averageYen: 200, diffYen: 100 },
    ]);
    expect(vm.monthDetails.value.income).toEqual([]);
  });

  it("monthlyTrend ends at the selected month and goToMonth moves the selection", () => {
    dataRef.value = {
      cashFlow: [],
      cashFlowMonthly: [
        { month: "2025-01", income: 100, fixed: 10, variable: 0, special: 0, categories: {} },
        { month: "2025-02", income: 200, fixed: 20, variable: 0, special: 0, categories: {} },
        { month: "2025-03", income: 300, fixed: 30, variable: 0, special: 0, categories: {} },
      ],
    };
    const vm = createVm();
    vm.selectedMonth.value = "2025-02";
    expect(vm.monthlyTrend.value).toEqual([
      { month: "2025-01", income: 100, fixed: 10, variable: 0, special: 0, expense: 10, net: 90, prevExpense: null },
      { month: "2025-02", income: 200, fixed: 20, variable: 0, special: 0, expense: 20, net: 180, prevExpense: null },
    ]);
    vm.goToMonth("2025-03");
    expect(vm.selectedMonth.value).toBe("2025-03");
    expect(vm.monthlyTrend.value.at(-1).month).toBe("2025-03");
    vm.goToMonth("2030-01");
    expect(vm.selectedMonth.value).toBe("2025-03");
  });

  it("chart rows map monthly and yearly data into the shared TrendChart shape", () => {
    dataRef.value = {
      cashFlow: [],
      cashFlowMonthly: [
        { month: "2025-01", income: 100, fixed: 10, variable: 0, special: 0, categories: {} },
        { month: "2025-02", income: 200, fixed: 20, variable: 0, special: 0, categories: {} },
      ],
    };
    incomeRef.value = [
      { year: 2024, payment: 1000, net: 800, withholdingTax: 100, socialInsurance: 100, cashOut: 300, netMinusCashOut: 500 },
      { year: 2025, payment: 1100, net: 900, withholdingTax: 100, socialInsurance: 100, cashOut: null, netMinusCashOut: null },
    ];
    const vm = createVm();
    vm.selectedMonth.value = "2025-02";
    expect(vm.monthlyChartRows.value).toEqual([
      { key: "2025-01", label: "2025/1", barPrimary: 100, barSecondary: 90, lines: { expense: 10, prevExpense: null } },
      { key: "2025-02", label: "2025/2", barPrimary: 200, barSecondary: 180, lines: { expense: 20, prevExpense: null } },
    ]);
    expect(vm.yearChartRows.value).toEqual([
      {
        key: "2024",
        label: "2024",
        barPrimary: 1000,
        barSecondary: 500,
        lines: { net: 800, withholdingTax: 100, socialInsurance: 100, cashOut: 300 },
      },
      {
        key: "2025",
        label: "2025",
        barPrimary: 1100,
        barSecondary: null,
        lines: { net: 900, withholdingTax: 100, socialInsurance: 100, cashOut: null },
      },
    ]);
  });

  it("goToYear moves only within the available years", () => {
    dataRef.value = {
      cashFlow: [],
      cashFlowMonthly: [
        { month: "2025-01", income: 0, fixed: 0, variable: 0, special: 0, categories: {} },
      ],
    };
    const vm = createVm();
    vm.selectedYear.value = "2025";
    vm.goToYear("2024");
    expect(vm.selectedYear.value).toBe("2025");
    vm.goToYear("2025");
    expect(vm.selectedYear.value).toBe("2025");
  });

  it("openDetailTab always starts from the plain detail view", async () => {
    const vm = createVm();
    vm.activeTab.value = "detail";
    vm.monthFilter.value = "2025-01";
    vm.largeCategoryFilter.value = "生活";
    vm.smallCategoryFilter.value = "食費";
    vm.handleSort({ key: "amount", order: "asc" });
    vm.includeTransfers.value = false;
    await nextTick();
    replace.mockClear();
    routeRef.fullPath = "/cash-flow/detail/202501/all/amount-asc";
    await nextTick();
    vm.openDetailTab();
    expect(vm.activeTab.value).toBe("detail");
    expect(vm.monthFilter.value).toBe("");
    expect(vm.largeCategoryFilter.value).toBe("");
    expect(vm.smallCategoryFilter.value).toBe("");
    expect(vm.includeTransfers.value).toBe(true);
    expect(vm.sortKey.value).toBe("date");
    expect(vm.sortOrder.value).toBe("desc");
    await nextTick();
    expect(replace).toHaveBeenCalledWith(
      expect.objectContaining({ path: "/cash-flow/detail/all/all/date-desc" }),
    );
  });

  it("falls back to defaults for unknown filter tokens and sort in the URL", () => {
    routeRef.fullPath = "/cash-flow/detail/all/z:1+t:bogus+broken+q:%E3%81/unknown-side";
    const vm = createVm();
    expect(vm.activeTab.value).toBe("detail");
    expect(vm.monthFilter.value).toBe("");
    expect(vm.typeFilter.value).toBe("");
    expect(vm.searchFilter.value).toBe("%E3%81");
    expect(vm.sortKey.value).toBe("date");
    expect(vm.sortOrder.value).toBe("desc");
  });

  it("ignores URLs outside the cash-flow paths", () => {
    routeRef.fullPath = "/balance-sheet";
    const vm = createVm();
    expect(vm.activeTab.value).toBe("monthly");
    expect(vm.selectedMonth.value).toBe("2025-01");
  });

  it("writes state changes back to the URL, keeping the share hash", async () => {
    routeRef.hash = "#share=abc";
    const vm = createVm();
    await nextTick();
    // 入口 /cash-flow は、月が決まったらその月の URL へ寄せる。
    expect(replace).toHaveBeenCalledWith({ path: "/cash-flow/202501", hash: "#share=abc" });
    replace.mockClear();
    routeRef.fullPath = "/cash-flow/202501";
    await nextTick();
    vm.activeTab.value = "yearly";
    await nextTick();
    expect(replace).toHaveBeenCalledWith({ path: "/cash-flow/yearly/2025", hash: "#share=abc" });
    replace.mockClear();
    routeRef.fullPath = "/cash-flow/yearly";
    await nextTick();
    vm.monthFilter.value = "2025-01";
    vm.largeCategoryFilter.value = "生活";
    vm.activeTab.value = "detail";
    await nextTick();
    expect(replace).toHaveBeenCalledWith({
      path: `/cash-flow/detail/202501/l:${encodeURIComponent("生活")}/date-desc`,
      hash: "#share=abc",
    });
  });

  it("does not navigate when the state already matches the URL", async () => {
    routeRef.fullPath = "/cash-flow/202501";
    createVm();
    await nextTick();
    expect(replace).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("falls back to the latest month when the URL month has no aggregate", async () => {
    routeRef.fullPath = "/cash-flow/199901";
    dataRef.value = { cashFlow: [] };
    const vm = createVm();
    expect(vm.selectedMonth.value).toBe("1999-01");
    dataRef.value = {
      cashFlow: [
        { date: "2025-01-01", amount: -1000, isTransfer: false, category: "食費", kind: "variable", type: "variable", largeCategory: "生活", smallCategory: "食費", name: "a" },
      ],
    };
    await nextTick();
    expect(vm.selectedMonth.value).toBe("2025-01");
  });

  it("restores state when the URL changes (browser back)", async () => {
    const vm = createVm();
    routeRef.fullPath = `/cash-flow/detail/202501/l:${encodeURIComponent("食費")}/date-desc`;
    await nextTick();
    expect(vm.activeTab.value).toBe("detail");
    expect(vm.largeCategoryFilter.value).toBe("食費");
    routeRef.fullPath = "/cash-flow/202501";
    await nextTick();
    expect(vm.activeTab.value).toBe("monthly");
    expect(vm.selectedMonth.value).toBe("2025-01");
  });

  it("builds the baseline profile and the month totals", () => {
    const vm = createVm();
    expect(vm.baselineProfile.value).toHaveProperty("averages");
    expect(vm.monthTotals.value).toEqual({
      income: 2000, expense: 1000, net: 1000, fixed: 0, variable: 1000, special: 0,
    });
    expect(vm.isCurrentMonth.value).toBe(false);
  });

  it("returns zero totals for a month without rows", () => {
    const vm = createVm();
    vm.selectedMonth.value = "1999-01";
    expect(vm.monthTotals.value).toEqual({
      income: 0, expense: 0, net: 0, fixed: 0, variable: 0, special: 0,
    });
  });

  it("flags the real current month as current", () => {
    const vm = createVm();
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
    const vm = createVm();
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

    const vm = createVm();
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

describe("jumpToCategoryDetail", () => {
  it("pushes the detail URL for the selected month and category, carrying the open section", () => {
    routeRef.fullPath = "/cash-flow/202502";
    const vm = createVm();
    expect(vm.selectedMonth.value).toBe("2025-02");
    push.mockClear();
    vm.jumpToCategoryDetail({ section: "fixed", label: "食費/食料品" });
    const filter = `l:${encodeURIComponent("食費")}+s:${encodeURIComponent("食料品")}`;
    expect(push).toHaveBeenCalledWith(
      expect.objectContaining({ path: `/cash-flow/detail/202502/${filter}/amount-asc/open/fixed` }),
    );
    expect(vm.plOpenSection.value).toBe("fixed");
  });

  it("handles a label without a small category, an unknown section and no arguments", () => {
    routeRef.fullPath = "/cash-flow/202502";
    const vm = createVm();
    push.mockClear();
    vm.jumpToCategoryDetail({ section: "expense", label: "その他入金" });
    expect(push).toHaveBeenCalledWith(
      expect.objectContaining({
        path: `/cash-flow/detail/202502/l:${encodeURIComponent("その他入金")}/amount-asc`,
      }),
    );
    push.mockClear();
    vm.jumpToCategoryDetail({ label: null });
    expect(push).toHaveBeenCalledWith(
      expect.objectContaining({ path: "/cash-flow/detail/202502/all/amount-asc" }),
    );
    push.mockClear();
    vm.jumpToCategoryDetail();
    expect(push).toHaveBeenCalledWith(
      expect.objectContaining({ path: "/cash-flow/detail/202502/all/amount-asc" }),
    );
  });

  it("does not push when already on that detail URL", () => {
    const filter = `l:${encodeURIComponent("食費")}+s:${encodeURIComponent("食料品")}`;
    // selectedMonth は明細データの最新月（このフィクスチャでは 2025-05）になる。
    routeRef.fullPath = `/cash-flow/detail/202505/${filter}/amount-asc/open/fixed`;
    const vm = createVm();
    push.mockClear();
    vm.jumpToCategoryDetail({ section: "fixed", label: "食費/食料品" });
    expect(push).not.toHaveBeenCalled();
  });

  it("sorts the jumped-to detail by amount so the biggest expense comes first", () => {
    dataRef.value = {
      cashFlow: [
        { date: "2025-02-05", amount: -1000, isTransfer: false, category: "食費/食料品", name: "small" },
        { date: "2025-02-06", amount: -9000, isTransfer: false, category: "食費/食料品", name: "big" },
        { date: "2025-02-07", amount: -3000, isTransfer: false, category: "食費/食料品", name: "mid" },
      ],
    };
    routeRef.fullPath = "/cash-flow/202502";
    const vm = createVm();
    push.mockClear();
    vm.jumpToCategoryDetail({ section: "fixed", label: "食費/食料品" });
    const detailPath = push.mock.calls.at(-1)[0].path;
    expect(detailPath).toContain("/amount-asc/");

    routeRef.fullPath = detailPath;
    const detail = createVm();
    expect(detail.sortKey.value).toBe("amount");
    expect(detail.sortOrder.value).toBe("asc");
    expect(detail.filteredCashFlow.value.map((row) => row.name)).toEqual(["big", "mid", "small"]);
  });
});

describe("plOpenSection URL state", () => {
  it("restores the open section from the monthly URL and writes changes back", async () => {
    routeRef.fullPath = "/cash-flow/202501/open/variable";
    const vm = createVm();
    expect(vm.plOpenSection.value).toBe("variable");
    replace.mockClear();
    vm.plOpenSection.value = "fixed";
    await nextTick();
    expect(replace).toHaveBeenCalledWith(
      expect.objectContaining({ path: "/cash-flow/202501/open/fixed" }),
    );
    replace.mockClear();
    vm.plOpenSection.value = "";
    await nextTick();
    expect(replace).toHaveBeenCalledWith(
      expect.objectContaining({ path: "/cash-flow/202501" }),
    );
  });

  it("ignores an unknown open value and unrelated query params", () => {
    routeRef.fullPath = "/cash-flow/202502/open/expense";
    const vm = createVm();
    expect(vm.plOpenSection.value).toBe("");
    routeRef.fullPath = "/cash-flow/202502?foo=1";
    const vm2 = createVm();
    expect(vm2.plOpenSection.value).toBe("");
  });

  it("backToMonthly keeps the open section from the detail URL", () => {
    const filter = `l:${encodeURIComponent("食費")}+s:${encodeURIComponent("食料品")}`;
    routeRef.fullPath = `/cash-flow/detail/202501/${filter}/date-desc/open/fixed`;
    const vm = createVm();
    expect(vm.plOpenSection.value).toBe("fixed");
    push.mockClear();
    vm.backToMonthly();
    expect(push).toHaveBeenCalledWith(
      expect.objectContaining({ path: "/cash-flow/202501/open/fixed" }),
    );
  });

  it("openMonthlyTab and openDetailTab close the section", () => {
    routeRef.fullPath = "/cash-flow/202501/open/fixed";
    const vm = createVm();
    expect(vm.plOpenSection.value).toBe("fixed");
    vm.openMonthlyTab();
    expect(vm.plOpenSection.value).toBe("");
    vm.plOpenSection.value = "variable";
    vm.openDetailTab();
    expect(vm.plOpenSection.value).toBe("");
  });
});

describe("useCashFlowViewModel yearly tab", () => {
  const yearAgg = (month, fixedLabel = "住宅/ローン返済") => ({
    month,
    income: 120000,
    fixed: 50000,
    variable: 30000,
    special: 0,
    categories: {
      income: { "収入/給与": 120000 },
      fixed: { [fixedLabel]: 50000 },
      variable: {},
      special: {},
    },
  });

  const setYearData = () => {
    dataRef.value = {
      cashFlow: [
        { date: "2023-01-15", name: "返済", category: "住宅/ローン返済", amount: -50000, isTransfer: false },
        { date: "2024-01-15", name: "返済", category: "住宅/ローン返済", amount: -50000, isTransfer: false },
        { date: "2025-01-15", name: "返済", category: "住宅/ローン返済", amount: -50000, isTransfer: false },
      ],
      cashFlowMonthly: [yearAgg("2023-01"), yearAgg("2024-01"), yearAgg("2025-01")],
    };
  };

  it("restores the yearly state from the URL and normalizes the entrance", async () => {
    setYearData();
    routeRef.fullPath = "/cash-flow/yearly/2024";
    const vm = createVm();
    expect(vm.activeTab.value).toBe("yearly");
    expect(vm.selectedYear.value).toBe("2024");
    expect(vm.yearStatement.value.totals.income).toBe(120000);
    // 2024 と同じ月（01）がそろっている年は 2023 と 2025
    expect(vm.yearStatement.value.baselineYears).toEqual(["2023", "2025"]);
    expect(vm.isCurrentYear.value).toBe(false);

    routeRef.fullPath = "/cash-flow/yearly";
    const entrance = createVm();
    expect(entrance.activeTab.value).toBe("yearly");
    expect(entrance.selectedYear.value).toBe("2025");
    await nextTick();
    expect(replace).toHaveBeenCalledWith(
      expect.objectContaining({ path: "/cash-flow/yearly/2025" }),
    );
  });

  it("navigates years within the available range", () => {
    setYearData();
    routeRef.fullPath = "/cash-flow/yearly/2024";
    const vm = createVm();
    expect(vm.availableYears.value).toEqual(["2025", "2024", "2023"]);
    expect(vm.canGoPrevYear.value).toBe(true);
    expect(vm.canGoNextYear.value).toBe(true);
    vm.goPrevYear();
    expect(vm.selectedYear.value).toBe("2023");
    expect(vm.canGoPrevYear.value).toBe(false);
    vm.goNextYear();
    vm.goNextYear();
    expect(vm.selectedYear.value).toBe("2025");
    expect(vm.canGoNextYear.value).toBe(false);
  });

  it("corrects an unknown year to the latest year", async () => {
    setYearData();
    routeRef.fullPath = "/cash-flow/yearly/2024";
    const vm = createVm();
    vm.selectedYear.value = "1999";
    await nextTick();
    expect(vm.selectedYear.value).toBe("2025");
  });

  it("openYearlyTab resets to the latest year with the section closed", () => {
    setYearData();
    routeRef.fullPath = "/cash-flow/yearly/2023/open/fixed";
    const vm = createVm();
    expect(vm.plOpenSection.value).toBe("fixed");
    vm.openYearlyTab();
    expect(vm.selectedYear.value).toBe("2025");
    expect(vm.plOpenSection.value).toBe("");
    expect(vm.activeTab.value).toBe("yearly");
  });

  it("jumps from a yearly category to the year-filtered detail and back", async () => {
    setYearData();
    routeRef.fullPath = "/cash-flow/yearly/2025/open/fixed";
    const vm = createVm();
    expect(vm.plOpenSection.value).toBe("fixed");
    expect(vm.yearDetails.value.fixed[0].label).toBe("住宅/ローン返済");

    vm.jumpToCategoryDetailFromYear({ section: "fixed", label: "住宅/ローン返済" });
    const detailPath = push.mock.calls.at(-1)[0].path;
    expect(detailPath).toBe(
      "/cash-flow/detail/2025/l:%E4%BD%8F%E5%AE%85+s:%E3%83%AD%E3%83%BC%E3%83%B3%E8%BF%94%E6%B8%88/amount-asc/open/fixed",
    );

    routeRef.fullPath = detailPath;
    const detail = createVm();
    expect(detail.activeTab.value).toBe("detail");
    expect(detail.monthFilter.value).toBe("2025");
    expect(detail.isYearFilter.value).toBe(true);
    // 年単位の絞り込みは直近12か月の切り捨てを受けない
    expect(detail.filteredCashFlow.value.map((row) => row.date)).toEqual(["2025-01-15"]);

    push.mockClear();
    detail.backToYearly();
    expect(push).toHaveBeenCalledWith(
      expect.objectContaining({ path: "/cash-flow/yearly/2025/open/fixed" }),
    );
  });
});

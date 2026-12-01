import { effectScope, nextTick, reactive, ref } from "vue";
import { describe, expect, it, vi, beforeEach } from "vitest";

const dataRef = ref(null);
const rawResponseRef = ref(null);

vi.mock("@/composables/usePortfolioData", () => ({
  usePortfolioData: () => ({ data: dataRef, loading: ref(false), error: ref(null), rawResponse: rawResponseRef }),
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

  it("handles category jump to detail and mfcf export", () => {
    const vm = createVm();
    expect(vm.selectedMonth.value).toBe("2025-01");
    vm.openDetail({ month: "2025-01", largeCategory: "生活" });
    expect(vm.activeTab.value).toBe("detail");
    expect(vm.largeCategoryFilter.value).toBe("生活");
    expect(vm.monthTotals.value.income).toBe(2000);
    expect(vm.getMonthlyMfcfJson("2025-01")).toContain("2025-01-01");
  });

  it("opens detail from a baseline face or a month difference", () => {
    const vm = createVm();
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

  it("jumpToDetail pushes the detail URL and the state follows the URL", async () => {
    const vm = createVm();
    vm.jumpToDetail({ month: "2025-01", largeCategory: "食費" });
    const detailPath = `/cash-flow/detail/202501/l:${encodeURIComponent("食費")}/date-desc`;
    expect(push).toHaveBeenCalledWith(expect.objectContaining({ path: detailPath }));
    // URL が変わると、状態は URL から復元される。
    routeRef.fullPath = detailPath;
    await nextTick();
    expect(vm.activeTab.value).toBe("detail");
    expect(vm.monthFilter.value).toBe("2025-01");
    expect(vm.largeCategoryFilter.value).toBe("食費");
    // 「月次に戻る」は明細の月の月次 URL へ進む。
    push.mockClear();
    vm.backToMonthly();
    expect(push).toHaveBeenCalledWith(expect.objectContaining({ path: "/cash-flow/202501" }));
    expect(back).not.toHaveBeenCalled();
  });

  it("jumpToDetail without params pushes the plain detail URL and skips a redundant push", async () => {
    const vm = createVm();
    vm.jumpToDetail();
    expect(push).toHaveBeenCalledWith(
      expect.objectContaining({ path: "/cash-flow/detail/all/all/date-desc" }),
    );
    routeRef.fullPath = "/cash-flow/detail/all/all/date-desc";
    await nextTick();
    push.mockClear();
    vm.jumpToDetail();
    expect(push).not.toHaveBeenCalled();
  });

  it("backToMonthly without a jump pushes the monthly URL of the detail month", () => {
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

  it("openDetailTab always starts from the plain detail view", async () => {
    const vm = createVm();
    vm.openDetail({ month: "2025-01", largeCategory: "生活", smallCategory: "食費" });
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
    expect(replace).toHaveBeenCalledWith({ path: "/cash-flow/yearly", hash: "#share=abc" });
    replace.mockClear();
    routeRef.fullPath = "/cash-flow/yearly";
    await nextTick();
    vm.openDetail({ month: "2025-01", largeCategory: "生活" });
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
    vm.jumpToDetail({ month: "2025-01", largeCategory: "食費" });
    await nextTick();
    routeRef.fullPath = "/cash-flow/202501";
    await nextTick();
    expect(vm.activeTab.value).toBe("monthly");
    expect(vm.selectedMonth.value).toBe("2025-01");
  });

  it("builds the baseline profile, the month totals and the month faces", () => {
    const vm = createVm();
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

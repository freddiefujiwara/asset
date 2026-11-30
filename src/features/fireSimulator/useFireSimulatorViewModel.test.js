import { ref, reactive } from "vue";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

const { growthTableSpy } = vi.hoisted(() => ({ growthTableSpy: vi.fn() }));
const mockData = ref({ cashFlow: [] });

vi.mock("@/composables/usePortfolioData", () => ({
  usePortfolioData: () => ({ data: mockData, loading: ref(false), error: ref(null) }),
}));

vi.mock("@/stores/portfolio", () => ({
  usePortfolioStore: () => reactive({
    data: mockData,
    loading: false,
    error: "",
    fetchPortfolio: vi.fn(),
  }),
}));

vi.mock("@/domain/fire", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    calculateFirePortfolio: () => ({ totalAssetsYen: 1000, riskAssetsYen: 700, cashAssetsYen: 300 }),
    getPast12MonthSummary: () => ({
      monthlyLivingExpenses: { average: 100, breakdown: [], averageSpecial: 0 },
      monthlyRegularIncome: { average: 200, breakdown: [] },
      annualBonus: { average: 120, breakdown: [] },
      monthCount: 12,
    }),
    estimateMortgageMonthlyPayment: () => 10,
    generateGrowthTable: (params) => {
      growthTableSpy(params);
      return { fireReachedMonth: 12, table: [{ month: 12, assets: 777 }] };
    },
    generateAnnualSimulation: () => [{ age: 40, income: 10, pension: 2, expenses: 3, investmentGain: 4, withdrawal: 5, assets: 6, cashAssets: 7, riskAssets: 8 }],
    calculateDaughterAssetsBreakdown: () => ({}),
    generateAlgorithmExplanationSegments: () => [{ value: "abc" }],
  };
});

import { useFireBaseParams } from "@/features/fireSimulator/useFireBaseParams";
import { useFireSimulatorViewModel } from "@/features/fireSimulator/useFireSimulatorViewModel";

describe("useFireSimulatorViewModel", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    growthTableSpy.mockClear();
    mockData.value = { cashFlow: [] };
  });

  it("derives key values and export text", () => {
    const vm = useFireSimulatorViewModel();
    expect(vm.firePortfolio.value.totalAssetsYen).toBe(1000);
    expect(vm.initialAssets.value).toBe(1000);
    expect(vm.monthlyExpense.value).toBe(100);
    expect(vm.requiredAssetsAtFire.value).toBe(777);
    expect(vm.copyAnnualTable()).toContain("incomeWithPensionYen");
    expect(vm.copyConditionsAndAlgorithm()).toContain("algorithmConstants");
    expect(vm.copyConditionsAndAlgorithm()).toContain("mortgageMonthlyPaymentYen");
  });

  it("uses the shared FIRE inputs with simulator-specific balances", () => {
    const vm = useFireSimulatorViewModel();
    const { baseParams } = useFireBaseParams();
    vm.annualReturnRate.value = 4.5;
    vm.useAutoFirstYearExtra.value = false;
    vm.manualPostFireFirstYearExtraExpense.value = 320000;

    expect(vm.growthData.value.fireReachedMonth).toBe(12);
    expect(growthTableSpy).toHaveBeenLastCalledWith({
      ...baseParams.value,
      initialAssets: 1000,
      riskAssets: 700,
    });
    expect(baseParams.value.annualReturnRate).toBeCloseTo(0.045);
    expect(vm.postFireFirstYearExtraExpense.value).toBe(320000);

    vm.useAutoFirstYearExtra.value = true;
    expect(vm.growthData.value.fireReachedMonth).toBe(12);
    expect(growthTableSpy.mock.lastCall[0].postFireFirstYearExtraExpense)
      .toBe(vm.postFireFirstYearExtraExpense.value);
    expect(vm.postFireFirstYearExtraExpense.value).not.toBe(320000);
  });

  it("switches the annual chart between the default and side FIRE tabs", () => {
    const vm = useFireSimulatorViewModel();
    expect(vm.annualChartTab.value).toBe("default");
    expect(vm.annualChartTabs.value.map((tab) => tab.id)).toEqual([
      "default",
      "side-4000000",
      "side-3000000",
      "side-2000000",
      "side-1000000",
    ]);
    expect(vm.annualChartTabs.value[0].label).toBe("フルFIRE");
    expect(vm.annualChartTabs.value[1].label).toMatch(/^サイドFIRE400万（/);
    expect(vm.selectedSideFire.value).toBeNull();
    expect(vm.displayedAnnualData.value).toBe(vm.annualSimulationData.value);

    vm.annualChartTab.value = "side-4000000";
    expect(vm.selectedSideFire.value?.annualIncomeYen).toBe(4000000);
    expect(vm.displayedAnnualData.value).not.toBe(vm.annualSimulationData.value);
    expect(vm.displayedAnnualData.value.length).toBeGreaterThan(0);
    expect(vm.displayedAnnotations.value.find((a) => a.label === "FIRE達成")).toBeUndefined();
    // コピーする表も表示中のタブに連動する。
    expect(vm.copyAnnualTable()).toContain("\"age\": 40");
  });

});

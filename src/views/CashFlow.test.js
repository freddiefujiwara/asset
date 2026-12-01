import { mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { describe, expect, it, vi } from "vitest";
import { nextTick, reactive, ref } from "vue";

const dataRef = ref({
  cashFlow: [
    {
      id: "2025-01-27::-61089::JPY::返済::住宅/ローン返済::0",
      date: "2025-01-27",
      amount: -61089,
      currency: "JPY",
      name: "返済",
      category: "住宅/ローン返済",
      isTransfer: false,
    },
  ],
  cashFlowMonthly: [
    {
      month: "2025-01",
      income: 900000,
      fixed: 300000,
      variable: 100000,
      special: 0,
      categories: {
        income: { "収入/給与": 900000 },
        fixed: { "住宅/ローン返済": 200000, "通信費/携帯": 5000 },
        variable: {},
        special: {},
      },
    },
  ],
});
const storeMock = {
  income: [],
  incomeLoading: false,
  fetchIncome: vi.fn(),
  ensureFullData: vi.fn(),
};
vi.mock("@/composables/usePortfolioData", () => ({
  usePortfolioData: () => ({
    data: dataRef,
    loading: ref(false),
    error: ref(null),
    rawResponse: ref(null),
    store: storeMock,
  }),
}));

const routeRef = reactive({ fullPath: "/cash-flow/202501", path: "/cash-flow/202501", hash: "" });
// 状態はすべてパスに載るので、location の path がそのまま URL になる。
const applyLocation = (location) => {
  routeRef.fullPath = String(location.path);
};
const replace = vi.fn(applyLocation);
const push = vi.fn(applyLocation);
vi.mock("vue-router", () => ({
  useRoute: () => routeRef,
  useRouter: () => ({ replace, push, back: vi.fn() }),
}));

import CashFlow from "./CashFlow.vue";

describe("CashFlow view: accordion open state round trip", () => {
  it("writes /open/<section> on expand, carries it to detail, and restores on back", async () => {
    const wrapper = mount(CashFlow, { global: { plugins: [createPinia()] } });
    await nextTick();
    const rows = wrapper.findAll(".pl-row");
    // rows: 収入 / 固定費 / 変動費 / 特別な支出 / 支出合計 / 純収支
    await rows[1].trigger("click");
    await nextTick();
    expect(wrapper.find(".pl-detail").exists()).toBe(true);
    expect(routeRef.fullPath).toBe("/cash-flow/202501/open/fixed");

    await wrapper.findAll(".pl-cat")[0].trigger("click");
    await nextTick();
    expect(routeRef.fullPath).toContain("/cash-flow/detail/202501/");
    expect(routeRef.fullPath).toContain("/open/fixed");

    await wrapper.find(".back-to-monthly").trigger("click");
    await nextTick();
    expect(routeRef.fullPath).toBe("/cash-flow/202501/open/fixed");
    expect(wrapper.find(".pl-detail").exists()).toBe(true);
  });
});

describe("CashFlow yearly round trip", () => {
  it("carries the open section from the yearly view to the year-filtered detail and back", async () => {
    routeRef.fullPath = "/cash-flow/yearly/2025";
    const wrapper = mount(CashFlow, { global: { plugins: [createPinia()] } });
    await nextTick();

    // 年次の P/L（2025年の収支）が表示される
    expect(wrapper.text()).toContain("2025年の収支");

    const rows = wrapper.findAll(".pl-row");
    await rows[1].trigger("click");
    await nextTick();
    expect(wrapper.find(".pl-detail").exists()).toBe(true);
    expect(routeRef.fullPath).toBe("/cash-flow/yearly/2025/open/fixed");

    await wrapper.findAll(".pl-cat")[0].trigger("click");
    await nextTick();
    expect(routeRef.fullPath).toBe(
      "/cash-flow/detail/2025/l:%E4%BD%8F%E5%AE%85+s:%E3%83%AD%E3%83%BC%E3%83%B3%E8%BF%94%E6%B8%88/date-desc/open/fixed",
    );

    // 明細（年単位の絞り込み）では「年次に戻る」になり、年次へ戻れる
    const backButton = wrapper.find(".back-to-monthly");
    expect(backButton.text()).toContain("年次に戻る");
    expect(backButton.text()).toContain("2025年の年次");
    await backButton.trigger("click");
    await nextTick();
    expect(routeRef.fullPath).toBe("/cash-flow/yearly/2025/open/fixed");
    expect(wrapper.find(".pl-detail").exists()).toBe(true);
  });
});

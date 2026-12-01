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
// 本物の vue-router の動きに合わせる：path に含めたクエリ文字列は
// 落ち、query フィールドに分けて渡した分だけが URL に残る。
const applyLocation = (location) => {
  const path = String(location.path).split("?")[0];
  const query = location.query ? `?${new URLSearchParams(location.query)}` : "";
  routeRef.fullPath = `${path}${query}`;
};
const replace = vi.fn(applyLocation);
const push = vi.fn(applyLocation);
vi.mock("vue-router", () => ({
  useRoute: () => routeRef,
  useRouter: () => ({ replace, push, back: vi.fn() }),
}));

import CashFlow from "./CashFlow.vue";

describe("CashFlow view: accordion open state round trip", () => {
  it("writes ?open= on expand, carries it to detail, and restores on back", async () => {
    const wrapper = mount(CashFlow, { global: { plugins: [createPinia()] } });
    await nextTick();
    const rows = wrapper.findAll(".pl-row");
    // rows: 収入 / 固定費 / 変動費 / 特別な支出 / 支出合計 / 純収支
    await rows[1].trigger("click");
    await nextTick();
    expect(wrapper.find(".pl-detail").exists()).toBe(true);
    expect(routeRef.fullPath).toBe("/cash-flow/202501?open=fixed");

    await wrapper.findAll(".pl-cat")[0].trigger("click");
    await nextTick();
    expect(routeRef.fullPath).toContain("/cash-flow/detail/202501/");
    expect(routeRef.fullPath).toContain("?open=fixed");

    await wrapper.find(".back-to-monthly").trigger("click");
    await nextTick();
    expect(routeRef.fullPath).toBe("/cash-flow/202501?open=fixed");
    expect(wrapper.find(".pl-detail").exists()).toBe(true);
  });
});

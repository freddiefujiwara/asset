import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { normalizeIncomeRows } from "@/domain/income";
import { normalizePortfolio } from "@/domain/normalize";
import sampleApi from "@/mocks/sampleApi.json";
import sampleIncome from "@/mocks/sampleIncome.json";
import { usePortfolioStore } from "@/stores/portfolio";
import CashFlow from "@/views/CashFlow.vue";

async function mountAt(path, mutator) {
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = usePortfolioStore();
  store.data = normalizePortfolio(sampleApi);
  store.rawResponse = sampleApi;
  store.income = normalizeIncomeRows(sampleIncome);
  store.fetchPortfolio = vi.fn();
  store.ensureFullData = vi.fn();
  store.fetchIncome = vi.fn();
  if (mutator) mutator(store);
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/cash-flow", component: CashFlow },
      { path: "/cash-flow/yearly", component: CashFlow },
      { path: "/cash-flow/yearly/:yyyy(\\d{4})", component: CashFlow },
      { path: "/cash-flow/yearly/:yyyy(\\d{4})/open/:section", component: CashFlow },
      { path: "/cash-flow/detail", component: CashFlow },
      { path: "/cash-flow/:yyyymm(\\d{6})", component: CashFlow },
      { path: "/cash-flow/:yyyymm(\\d{6})/open/:section", component: CashFlow },
      { path: "/cash-flow/detail/:period/:filter/:sort", component: CashFlow },
      { path: "/cash-flow/detail/:period/:filter/:sort/open/:section", component: CashFlow },
    ],
  });
  await router.push(path);
  await router.isReady();
  const wrapper = mount(CashFlow, { global: { plugins: [pinia, router] } });
  await nextTick();
  return { wrapper, store, router };
}

describe("CashFlow view with sample data", () => {
  beforeEach(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    });
  });

  it("monthly tab: nav, pl rows, chart select", async () => {
    const { wrapper } = await mountAt("/cash-flow");
    expect(wrapper.text()).toContain("の収支");
    for (const btn of wrapper.findAll(".month-nav-button")) {
      if (!btn.attributes("disabled")) await btn.trigger("click");
      await nextTick();
    }
    for (const row of wrapper.findAll(".pl-row")) {
      await row.trigger("click");
      await nextTick();
    }
    const cats = wrapper.findAll(".pl-cat");
    if (cats.length) await cats[0].trigger("click");
    await nextTick();
    wrapper.unmount();
  });

  it("detail tab: filters, sort, copy, reset, back", async () => {
    const { wrapper } = await mountAt("/cash-flow/detail");
    expect(wrapper.text()).toContain("フィルター");
    const selects = wrapper.findAll("select");
    for (const select of selects) {
      const options = select.findAll("option");
      if (options.length > 1) {
        await select.setValue(options[1].element.value);
        await nextTick();
      }
    }
    await wrapper.find('input[type="text"]').setValue("サンプル");
    await wrapper.find('input[type="checkbox"]').setValue(true);
    await nextTick();
    for (const btn of wrapper.findAll("button.sort-button")) {
      await btn.trigger("click");
    }
    for (const btn of wrapper.findAll(".api-actions button")) {
      await btn.trigger("click");
    }
    const reset = wrapper.findAll("button").find((b) => b.text() === "リセット");
    await reset.trigger("click");
    await wrapper.find(".back-to-monthly").trigger("click");
    await nextTick();
    wrapper.unmount();
  });

  it("yearly tab: nav, pl, income table", async () => {
    const { wrapper } = await mountAt("/cash-flow/yearly");
    expect(wrapper.text()).toContain("年の収支");
    for (const btn of wrapper.findAll(".month-nav-button")) {
      if (!btn.attributes("disabled")) await btn.trigger("click");
      await nextTick();
    }
    for (const row of wrapper.findAll(".pl-row")) {
      await row.trigger("click");
      await nextTick();
    }
    const cats = wrapper.findAll(".pl-cat");
    if (cats.length) await cats[0].trigger("click");
    await nextTick();
    wrapper.unmount();
  });

  it("tab switching through all tabs", async () => {
    const { wrapper } = await mountAt("/cash-flow");
    for (const tab of wrapper.findAll(".owner-tab")) {
      await tab.trigger("click");
      await nextTick();
      await nextTick();
    }
    wrapper.unmount();
  });

  it("loading / error / empty states", async () => {
    const loading = await mountAt("/cash-flow", (s) => {
      s.loading = true;
    });
    expect(loading.wrapper.text()).toContain("読み込み中");
    loading.wrapper.unmount();
    const err = await mountAt("/cash-flow", (s) => {
      s.error = "失敗しました";
    });
    expect(err.wrapper.text()).toContain("失敗しました");
    err.wrapper.unmount();
    const empty = await mountAt("/cash-flow/yearly", (s) => {
      s.data = normalizePortfolio({});
      s.income = [];
      s.incomeLoading = true;
    });
    expect(empty.wrapper.text()).toContain("年の収支");
    empty.wrapper.unmount();
    const emptyDetail = await mountAt("/cash-flow/detail", (s) => {
      s.data = normalizePortfolio({});
    });
    expect(emptyDetail.wrapper.text()).toContain("フィルター");
    emptyDetail.wrapper.unmount();
  });
});

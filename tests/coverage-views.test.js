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
import BalanceSheet from "@/views/BalanceSheet.vue";
import FireSimulator from "@/views/FireSimulator.vue";

function setupStore(mutator) {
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
  return { pinia, store };
}

function makeRouter(path) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/balance-sheet", component: BalanceSheet },
      { path: "/balance-sheet/detail", component: BalanceSheet },
      { path: "/balance-sheet/trend", component: BalanceSheet },
      { path: "/fire", component: FireSimulator },
      { path: "/:pathMatch(.*)*", component: BalanceSheet },
    ],
  });
  router.push(path);
  return router;
}

async function mountAt(component, path, mutator) {
  const { pinia, store } = setupStore(mutator);
  const router = makeRouter(path);
  await router.isReady();
  const wrapper = mount(component, { global: { plugins: [pinia, router] }, attachTo: document.body });
  await nextTick();
  return { wrapper, store, router };
}

describe("BalanceSheet view with sample data", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    });
    Element.prototype.scrollIntoView = vi.fn();
    globalThis.ResizeObserver = class {
      constructor(cb) { this.cb = cb; }
      observe() { this.cb(); }
      disconnect() {}
    };
  });

  it("renders overview, switches owners and copies status", async () => {
    const { wrapper } = await mountAt(BalanceSheet, "/balance-sheet");
    expect(wrapper.text()).toContain("総資産");
    expect(wrapper.text()).toContain("バランスシート");
    const ownerTabs = wrapper.findAll(".owner-tabs")[1].findAll("button");
    for (const tab of ownerTabs) {
      await tab.trigger("click");
      await nextTick();
    }
    const copy = wrapper.findAll("button").find((b) => b.text().includes("資産状況をコピー"));
    if (copy) await copy.trigger("click");
    const legend = wrapper.findAll(".legend-item");
    if (legend.length) await legend[0].trigger("click");
    wrapper.unmount();
  });

  it("renders detail tab with tables, jump links and sorting", async () => {
    const { wrapper } = await mountAt(BalanceSheet, "/balance-sheet/detail");
    expect(wrapper.find(".section-jump").exists()).toBe(true);
    for (const link of wrapper.findAll(".section-jump a")) {
      await link.trigger("click");
    }
    for (const link of wrapper.findAll(".back-top-wrap a")) {
      await link.trigger("click");
    }
    for (const btn of wrapper.findAll("button.sort-button").slice(0, 6)) {
      await btn.trigger("click");
      await btn.trigger("click");
    }
    wrapper.unmount();
  });

  it("renders trend tab", async () => {
    const { wrapper } = await mountAt(BalanceSheet, "/balance-sheet/trend");
    expect(wrapper.text()).toContain("推移");
    wrapper.unmount();
  });

  it("tab buttons navigate, active tab click is a no-op", async () => {
    const { wrapper, router } = await mountAt(BalanceSheet, "/balance-sheet");
    const tabs = wrapper.findAll(".owner-tabs")[0].findAll("button");
    await tabs[0].trigger("click");
    expect(router.currentRoute.value.path).toBe("/balance-sheet");
    await tabs[1].trigger("click");
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe("/balance-sheet/detail"));
    wrapper.unmount();
  });

  it("shows loading and error states and share card for owner session", async () => {
    const loading = await mountAt(BalanceSheet, "/balance-sheet", (s) => {
      s.loading = true;
    });
    expect(loading.wrapper.text()).toContain("読み込み中");
    loading.wrapper.unmount();
    const err = await mountAt(BalanceSheet, "/balance-sheet", (s) => {
      s.error = "取得に失敗しました";
      s.hasSession = true;
    });
    expect(err.wrapper.text()).toContain("取得に失敗しました");
    err.wrapper.unmount();
  });

  it("renders with empty data", async () => {
    const { wrapper } = await mountAt(BalanceSheet, "/balance-sheet/detail", (s) => {
      s.data = normalizePortfolio({});
      s.rawResponse = {};
    });
    expect(wrapper.text()).toContain("明細");
    wrapper.unmount();
    const trend = await mountAt(BalanceSheet, "/balance-sheet/trend", (s) => {
      s.data = normalizePortfolio({});
      s.rawResponse = {};
    });
    expect(trend.wrapper.text()).toContain("推移");
    trend.wrapper.unmount();
  });
});

describe("FireSimulator view with sample data", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    globalThis.ResizeObserver = class {
      constructor(cb) { this.cb = cb; }
      observe() { this.cb(); }
      disconnect() {}
    };
  });
  it("renders scenarios and switches options", async () => {
    const { wrapper } = await mountAt(FireSimulator, "/fire");
    expect(wrapper.text()).toContain("サイドFIRE予測");
    const groups = wrapper.findAll(".rate-switch");
    for (const group of groups) {
      const btns = group.findAll("button");
      await btns[btns.length - 1].trigger("click");
      await nextTick();
    }
    const hits = wrapper.findAll("rect.hit-area");
    if (hits.length) await hits[0].trigger("click");
    wrapper.unmount();
  }, 30000);
  it("shows loading / error / no-input states", async () => {
    const loading = await mountAt(FireSimulator, "/fire", (s) => {
      s.loading = true;
    });
    expect(loading.wrapper.text()).toContain("読み込み中");
    loading.wrapper.unmount();
    const err = await mountAt(FireSimulator, "/fire", (s) => {
      s.error = "失敗";
    });
    expect(err.wrapper.text()).toContain("失敗");
    err.wrapper.unmount();
    const empty = await mountAt(FireSimulator, "/fire", (s) => {
      s.data = null;
      s.income = null;
    });
    expect(empty.wrapper.text()).toContain("サイドFIRE予測");
    empty.wrapper.unmount();
  });
});

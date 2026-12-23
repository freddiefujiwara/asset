import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick, ref } from "vue";
import AssetCategoryCard from "@/components/AssetCategoryCard.vue";
import CopyButton from "@/components/CopyButton.vue";
import ExternalLinkIcon from "@/components/ExternalLinkIcon.vue";
import HoldingTable from "@/components/HoldingTable.vue";
import PieChart from "@/components/PieChart.vue";
import { useInitialHashRestore } from "@/composables/useInitialHashRestore";
import { usePortfolioData } from "@/composables/usePortfolioData";
import { fireDate, formatMonths } from "@/features/sideFire/formatters";
import { useHoldingTableViewModel } from "@/features/holdings/useHoldingTableViewModel";
import { usePortfolioStore } from "@/stores/portfolio";
import { useUiStore } from "@/stores/ui";

describe("AssetCategoryCard / ExternalLinkIcon", () => {
  it("renders asset and liability variants and defaults", () => {
    const a = mount(AssetCategoryCard, { props: { title: "預金", amountYen: 12345, count: 3 } });
    expect(a.text()).toContain("預金");
    expect(a.text()).toContain("3件");
    expect(a.find(".amount-value").classes()).toContain("is-positive");
    const b = mount(AssetCategoryCard, { props: { title: "借入", amountYen: 500, isLiability: true } });
    expect(b.find(".amount-value").text()).toMatch(/^-/);
    expect(b.find(".amount-value").classes()).toContain("is-negative");
    expect(b.text()).toContain("0件");
    const c = mount(AssetCategoryCard, { props: { title: "x", count: "bad" } });
    expect(c.text()).toContain("0件");
  });
  it("renders the icon", () => {
    expect(mount(ExternalLinkIcon).find("svg.external-link-icon").exists()).toBe(true);
  });
});

describe("PieChart", () => {
  it("renders slices, legend, formatter and select emit", async () => {
    const w = mount(PieChart, {
      props: {
        title: "内訳",
        data: [
          { label: "大", value: 75, color: "#111111" },
          { label: "小", value: 25 },
          { label: "ゼロ", value: 0 },
          { label: "負", value: -5 },
        ],
      },
    });
    expect(w.findAll("path")).toHaveLength(2);
    expect(w.text()).toContain("75.0%");
    await w.findAll(".legend-item")[0].trigger("click");
    expect(w.emitted("select")).toEqual([["大"]]);
    const f = mount(PieChart, {
      props: { title: "t", data: [{ label: "a", value: 10 }], valueFormatter: (v) => `${v}円` },
    });
    expect(f.text()).toContain("(10円)");
  });
  it("renders empty state with defaults", () => {
    const w = mount(PieChart, { props: { title: "空" } });
    expect(w.findAll("path")).toHaveLength(0);
    const z = mount(PieChart, { props: { title: "空", data: [{ label: "a", value: 0 }] } });
    expect(z.findAll(".legend-item")).toHaveLength(0);
  });
});

describe("CopyButton", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  const mountBtn = (props = {}) =>
    mount(CopyButton, { props: { label: "コピー", copyValue: "hello", ...props }, global: { plugins: [] } });

  it("copies via clipboard, shows success then reverts", async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const w = mountBtn();
    await w.trigger("click");
    expect(writeText).toHaveBeenCalledWith("hello");
    expect(w.text()).toBe("コピー完了！");
    vi.advanceTimersByTime(1800);
    await nextTick();
    expect(w.text()).toBe("コピー");
  });
  it("supports function value and custom success label", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const w = mountBtn({ copyValue: async () => "fn", successLabel: "済" });
    await w.trigger("click");
    expect(writeText).toHaveBeenCalledWith("fn");
    await nextTick();
    expect(w.text()).toBe("済");
  });
  it("falls back to textarea when clipboard is unavailable", async () => {
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    document.execCommand = vi.fn(() => true);
    const w = mountBtn();
    await w.trigger("click");
    expect(document.execCommand).toHaveBeenCalledWith("copy");
    expect(w.text()).toBe("コピー完了！");
  });
  it("falls back when navigator itself is unavailable", async () => {
    vi.stubGlobal("navigator", undefined);
    document.execCommand = vi.fn(() => true);
    const w = mountBtn();
    await w.trigger("click");
    expect(document.execCommand).toHaveBeenCalledWith("copy");
    vi.unstubAllGlobals();
  });
  it("logs copy failures", async () => {
    const err = new Error("no");
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockRejectedValue(err) },
      configurable: true,
    });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const w = mountBtn();
    await w.trigger("click");
    expect(spy).toHaveBeenCalledWith("Failed to copy:", err);
    expect(w.text()).toBe("コピー");
  });
  it("is disabled on privacy mode only when requested", async () => {
    const ui = useUiStore();
    ui.privacyMode = true;
    const w = mountBtn({ disabledOnPrivacy: true });
    expect(w.attributes("disabled")).toBeDefined();
    expect(w.attributes("title")).toContain("モザイク");
    w.element.removeAttribute("disabled");
    await w.trigger("click");
    const w2 = mountBtn();
    expect(w2.attributes("disabled")).toBeUndefined();
    expect(w2.attributes("title")).toBe("");
  });
});

describe("HoldingTable + view model", () => {
  const columns = [
    { key: "銘柄名", label: "銘柄名" },
    { key: "評価額", label: "評価額" },
    { key: "評価損益", label: "評価損益" },
    { key: "評価損益率", label: "評価損益率" },
    { key: "__dailyChange", label: "前日比" },
    { key: "数量", label: "数量" },
    { key: "名称", label: "名称" },
  ];
  const rows = [
    { 銘柄名: "株A", 銘柄コード: "1001", 評価額: 300, 評価損益: 10, 評価損益率: "5", 数量: 2, 名称: "n1", 前日比: 30 },
    { 銘柄名: "株B", 評価額: 100, 評価損益: -20, 評価損益率: "-3%", 数量: null, 名称: "n2" },
    { 銘柄名: "株C", 銘柄コード: "", 評価額: 100, 評価損益: 0, 評価損益率: 0, 数量: 1, 名称: "n3", 前日比: -10, 現在価値: undefined },
    { 銘柄名: "株D", 評価額: null, 評価損益: null, 評価損益率: null, 数量: 0, 名称: "n4", 前日比: 5 },
  ];
  it("renders links, amounts, sorting toggles", async () => {
    const w = mount(HoldingTable, { props: { title: "保有", rows, columns }, slots: { action: "<span>act</span>" } });
    expect(w.text()).toContain("保有（4件）");
    expect(w.find("a.stock-link").exists()).toBe(true);
    const sortBtn = w.findAll("button.sort-button")[0];
    await sortBtn.trigger("click"); // asc
    expect(sortBtn.text()).toContain("↑");
    await sortBtn.trigger("click"); // desc
    expect(w.findAll("button.sort-button")[0].text()).toContain("↓");
    await w.findAll("button.sort-button")[0].trigger("click"); // asc again
    expect(w.findAll("button.sort-button")[0].text()).toContain("↑");
  });
  it("renders defaults and liability amounts", () => {
    const w = mount(HoldingTable, { props: { title: "空" } });
    expect(w.text()).toContain("空（0件）");
    const l = mount(HoldingTable, {
      props: { title: "負債", isLiability: true, rows: [{ 評価額: 100 }], columns: [{ key: "評価額", label: "評価額" }] },
    });
    expect(l.text()).toMatch(/-/);
  });
  it("view model edge cases", () => {
    const vm = useHoldingTableViewModel({ rows: "bad", columns, isLiability: false });
    expect(vm.safeRows.value).toEqual([]);
    expect(vm.displayedRows.value).toEqual([]);
    vm.toggleSort({ key: "数量", label: "数量" }); // not sortable: no-op
    expect(vm.sortMarker({ key: "数量" })).toBe("");
    const vm2 = useHoldingTableViewModel({ rows, columns, isLiability: false });
    // sort by daily change: rows without daily value go last, ties keep order
    vm2.toggleSort({ key: "__dailyChange", label: "前日比" });
    expect(vm2.displayedRows.value.map((r) => r.銘柄名)).toEqual(["株B", "株C", "株D", "株A"]);
    vm2.toggleSort({ key: "__dailyChange", label: "前日比" });
    expect(vm2.displayedRows.value[0].銘柄名).toBe("株A");
    // formatCell branches
    expect(vm2.formatCell({ key: "__dailyChange", label: "前日比" }, {})).toBe("-");
    expect(vm2.formatCell({ key: "__dailyChange", label: "前日比" }, { 前日比: 10 })).not.toContain("(");
    expect(vm2.formatCell({ key: "__dailyChange", label: "前日比" }, { 前日比: 10, 現在価値: 110 })).toContain("(");
    expect(vm2.formatCell({ key: "数量", label: "数量" }, { 数量: null })).toBe("-");
    expect(vm2.formatCell({ key: "評価損益率", label: "率" }, { 評価損益率: "5" })).toBe("5%");
    expect(vm2.formatCell({ key: "評価損益率", label: "率" }, { 評価損益率: "5%" })).toBe("5%");
    expect(vm2.formatCell({ key: "数量", label: "数量" }, { 数量: 3 })).toBe(3);
    expect(vm2.isAmountColumn({ key: "__dailyChange", label: "金額" })).toBe(false);
    expect(vm2.isAmountColumn({ key: "金額コード", label: "金額コード" })).toBe(false);
    expect(vm2.cellClass({ key: "評価損益", label: "評価損益" }, { 評価損益: 0 })).toBe("");
    expect(vm2.cellClass({ key: "評価損益率", label: "評価損益率" }, { 評価損益率: -1 })).toContain("is-negative");
    expect(vm2.cellClass({ key: "__dailyChange", label: "前日比" }, { 前日比: 0 })).toBe("");
    expect(vm2.cellClass({ key: "__dailyChange", label: "前日比" }, {})).toBe("");
    expect(vm2.cellClass({ key: "数量", label: "数量" }, { 数量: 1 })).toBe("");
    expect(vm2.cellClass({ key: "銘柄名", label: "銘柄名" }, {})).toContain("cell-name");
    expect(vm2.isStockNameColumn({ key: "銘柄名", label: "銘柄名" }, null)).toBeFalsy();
    // equal sort values keep original order; both-null daily
    const vm3 = useHoldingTableViewModel({
      rows: [{ 評価額: 100, id: 1 }, { 評価額: 100, id: 2 }, { id: 3 }, { id: 4 }],
      columns,
      isLiability: true,
    });
    vm3.toggleSort({ key: "評価額", label: "評価額" });
    expect(vm3.displayedRows.value.map((r) => r.id)).toEqual([3, 4, 1, 2]);
    expect(vm3.formatCell({ key: "評価額", label: "評価額" }, { 評価額: 100 })).toMatch(/^-/);
    const vm4 = useHoldingTableViewModel({ rows: [{ id: 1 }, { id: 2 }], columns, isLiability: false });
    vm4.toggleSort({ key: "__dailyChange", label: "前日比" });
    expect(vm4.displayedRows.value.map((r) => r.id)).toEqual([1, 2]);
    const vm5 = useHoldingTableViewModel({
      rows: [{ id: 1 }, { id: 2, 前日比: 5 }, { id: 3 }],
      columns,
      isLiability: false,
    });
    vm5.toggleSort({ key: "__dailyChange", label: "前日比" });
    expect(vm5.displayedRows.value.map((r) => r.id)).toEqual([2, 1, 3]);
  });
});

describe("sideFire formatters", () => {
  it("formats dates and months incl. unreachable", () => {
    expect(fireDate(1200)).toContain("未達成");
    expect(fireDate(-1)).toContain("未達成");
    expect(fireDate(0, new Date(2026, 0, 15))).toBe("2026年1月");
    expect(fireDate(13, new Date(2026, 0, 15))).toBe("2027年2月");
    expect(formatMonths(1200)).toBe("100年以上");
    expect(formatMonths(-5)).toBe("100年以上");
    expect(formatMonths(5)).toBe("5ヶ月");
    expect(formatMonths(25)).toBe("2年1ヶ月");
  });
});

describe("usePortfolioData", () => {
  it("fetches on mount only when empty", async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const store = usePortfolioStore();
    store.fetchPortfolio = vi.fn();
    const Host = defineComponent({
      setup() {
        const r = usePortfolioData();
        return () => h("div", String(Boolean(r.data.value)));
      },
    });
    mount(Host, { global: { plugins: [pinia] } });
    expect(store.fetchPortfolio).toHaveBeenCalledTimes(1);
    store.data = { x: 1 };
    mount(Host, { global: { plugins: [pinia] } });
    expect(store.fetchPortfolio).toHaveBeenCalledTimes(1);
    store.data = null;
    store.loading = true;
    mount(Host, { global: { plugins: [pinia] } });
    expect(store.fetchPortfolio).toHaveBeenCalledTimes(1);
    store.loading = false;
    store.error = "e";
    mount(Host, { global: { plugins: [pinia] } });
    expect(store.fetchPortfolio).toHaveBeenCalledTimes(1);
  });
});

describe("useInitialHashRestore", () => {
  const host = (route, router, loading, isReady) =>
    defineComponent({
      setup() {
        useInitialHashRestore({ route, router, loading, isReady });
        return () => h("div", { id: "target" }, "t");
      },
    });
  afterEach(() => {
    document.body.innerHTML = "";
  });
  it("restores a normal hash after ready and scrolls", async () => {
    document.body.innerHTML = '<div id="target"></div>';
    const el = document.getElementById("target");
    el.scrollIntoView = vi.fn();
    const route = { path: "/balance-sheet", hash: "#target" };
    const router = { replace: vi.fn().mockResolvedValue(undefined) };
    const loading = ref(true);
    const isReady = ref(false);
    mount(host(route, router, loading, isReady), { attachTo: document.body });
    await nextTick();
    expect(router.replace).toHaveBeenCalledWith({ path: "/balance-sheet", hash: "" });
    loading.value = false;
    await nextTick();
    isReady.value = true;
    await vi.waitFor(() => expect(router.replace).toHaveBeenCalledWith({ path: "/balance-sheet", hash: "#target" }));
    await vi.waitFor(() => expect(el.scrollIntoView).toHaveBeenCalled());
    // second trigger is a no-op (already restored)
    loading.value = true;
    loading.value = false;
    await nextTick();
  });
  it("ignores share hashes and missing hash / missing target", async () => {
    const router = { replace: vi.fn().mockResolvedValue(undefined) };
    mount(host({ path: "/", hash: "#share=abc" }, router, ref(false), ref(true)));
    await nextTick();
    expect(router.replace).not.toHaveBeenCalled();
    mount(host({ path: "/", hash: "" }, router, ref(false), ref(true)));
    await nextTick();
    expect(router.replace).not.toHaveBeenCalled();
    // hash target that does not exist: restore still replaces, scroll is skipped
    const router2 = { replace: vi.fn().mockResolvedValue(undefined) };
    mount(host({ path: "/", hash: "#missing" }, router2, ref(false), ref(true)));
    await vi.waitFor(() => expect(router2.replace).toHaveBeenCalledWith({ path: "/", hash: "#missing" }));
  });
});

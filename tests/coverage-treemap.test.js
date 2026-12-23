import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AssetTreemap from "@/components/AssetTreemap.vue";

describe("AssetTreemap coverage", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    globalThis.ResizeObserver = class {
      constructor(cb) { this.cb = cb; }
      observe() { this.cb(); }
      disconnect() {}
    };
  });
  const tiles = [
    { name: "大", symbol: "1111", value: 1000000, changeRate: 2.5, dailyChange: 10000, profit: 50000, details: [{ institution: "A", value: 600000 }, { institution: "B", value: 400000 }] },
    { name: "中", value: 500000, changeRate: -3, useProfitRate: true, profit: -1000 },
    { name: "小", symbol: "", value: 1000, changeRate: 0 },
    { name: "極小", value: 1 },
    { name: "ゼロ", value: 0, changeRate: undefined, details: [{ institution: "A", value: 0 }] },
  ];
  it("renders tiles and tooltips for each variant", async () => {
    const w = mount(AssetTreemap, { props: { title: "保有", tiles }, attachTo: document.body });
    expect(w.text()).toContain("大");
    for (const tile of w.findAll(".stock-tile")) {
      await tile.trigger("mousemove", { clientX: 10, clientY: 20 });
      expect(document.body.querySelector(".stock-tile-tooltip")).not.toBeNull();
      await tile.trigger("mouseleave");
    }
    w.unmount();
  });
  it("hides daily change when disabled", async () => {
    const w = mount(AssetTreemap, { props: { title: "t", tiles, showDailyChange: false }, attachTo: document.body });
    await w.findAll(".stock-tile")[0].trigger("mousemove", { clientX: 0, clientY: 0 });
    expect(document.body.textContent).not.toContain("前日比");
    w.unmount();
  });
  it("empty and null-ish tiles", () => {
    const w = mount(AssetTreemap, { props: { title: "t", tiles: [] } });
    expect(w.text()).toContain("有効なデータがありません");
    const w2 = mount(AssetTreemap, { props: { title: "t", tiles: null } });
    expect(w2.text()).toContain("有効なデータがありません");
  });
  it("uses container width when available", () => {
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { get: () => 640, configurable: true });
    try {
      const w = mount(AssetTreemap, { props: { title: "t", tiles }, attachTo: document.body });
      expect(w.findAll(".stock-tile").length).toBeGreaterThan(0);
      w.unmount();
    } finally {
      delete HTMLElement.prototype.clientWidth;
    }
  });
  it("slot title", () => {
    const w = mount(AssetTreemap, { props: { title: "t", tiles }, slots: { title: "カスタム" } });
    expect(w.text()).toContain("カスタム");
  });
});

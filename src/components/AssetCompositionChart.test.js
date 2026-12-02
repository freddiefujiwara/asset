import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import AssetCompositionChart from "./AssetCompositionChart.vue";

const points = [
  {
    month: "2026-11",
    total: 300,
    segments: { deposit: 100, stock: 0, fund: 200, pension: 0, crypto: 0, point: 0 },
  },
  {
    month: "2026-12",
    total: 330,
    segments: { deposit: 120, stock: 0, fund: 210, pension: 0, crypto: 0, point: 0 },
  },
];

describe("AssetCompositionChart", () => {
  it("renders one stacked rect per positive segment and the legend", () => {
    const wrapper = mount(AssetCompositionChart, { props: { points } });
    // 各月とも預金・現金と投資信託だけが正の値なので、バーは2本ずつ。
    expect(wrapper.findAll("rect")).toHaveLength(4);
    expect(wrapper.text()).toContain("預金・現金");
    expect(wrapper.text()).toContain("投資信託");
    expect(wrapper.text()).toContain("暗号資産");
    expect(wrapper.find(".asset-composition-y-axis-label").exists()).toBe(true);
  });

  it("shows the empty message without points", () => {
    const wrapper = mount(AssetCompositionChart, { props: { points: [] } });
    expect(wrapper.find("svg").exists()).toBe(false);
    expect(wrapper.text()).toContain("グラフのデータがまだありません");
  });

  it("thins the year labels over a long range", () => {
    const longPoints = [];
    for (let year = 2014; year <= 2040; year++) {
      longPoints.push({
        month: `${year}-01`,
        total: 100,
        segments: { deposit: 100, stock: 0, fund: 0, pension: 0, crypto: 0, point: 0 },
      });
    }
    const wrapper = mount(AssetCompositionChart, { props: { points: longPoints } });
    const labels = wrapper
      .findAll("text")
      .map((node) => node.text())
      .filter((text) => /年$/.test(text));
    expect(labels.length).toBeLessThan(longPoints.length);
    expect(labels[0]).toMatch(/^\d{4}年$/);
  });
});

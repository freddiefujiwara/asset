import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import YearlyAssetChangeChart from "./YearlyAssetChangeChart.vue";

const rows = [
  { key: "2020", label: "2020", net: 600000, market: 400000, delta: 1000000, netRate: null, marketRate: null, deltaRate: null },
  { key: "2021", label: "2021", net: 250000, market: -550000, delta: -300000, netRate: 0.125, marketRate: -0.275, deltaRate: -0.15 },
  { key: "2022", label: "2022", net: null, market: null, delta: 500000, netRate: null, marketRate: null, deltaRate: 0.2 },
];

const mountChart = (props = {}) =>
  mount(YearlyAssetChangeChart, { props: { rows, step: 500000, ...props } });

describe("YearlyAssetChangeChart", () => {
  it("renders three bars per year, skipping null values", () => {
    const wrapper = mountChart();
    const bars = wrapper
      .findAll("rect")
      .filter((rect) => rect.attributes("fill")?.startsWith("#"));
    // 2020年は3本、2021年は3本、2022年は資産の増減のみ1本。
    expect(bars).toHaveLength(7);
    expect(wrapper.text()).toContain("2020");
    expect(wrapper.text()).toContain("2022");
  });

  it("draws one polyline segment per rate series and dots for each rate point", () => {
    const wrapper = mountChart();
    expect(wrapper.findAll("polyline")).toHaveLength(3);
    // 率の点は2021年の3件と2022年の資産増減率1件。
    expect(wrapper.findAll("circle")).toHaveLength(4);
  });

  it("shows yen ticks on the left and percent ticks on the right", () => {
    const wrapper = mountChart();
    expect(wrapper.text()).toContain("100万円");
    expect(wrapper.text()).toContain("-100万円");
    expect(wrapper.text()).toContain("20%");
    expect(wrapper.text()).toContain("-30%");
  });

  it("lists bars then rate lines in the legend", () => {
    const wrapper = mountChart();
    const legend = wrapper.findAll(".legend-item").map((item) => item.text());
    expect(legend).toEqual([
      "純収支",
      "運用損益など",
      "資産の増減",
      "純収支率",
      "運用損益率",
      "資産増減率",
    ]);
  });

  it("shows a placeholder when there are no rows", () => {
    const wrapper = mountChart({ rows: [] });
    expect(wrapper.find("svg").exists()).toBe(false);
    expect(wrapper.text()).toContain("グラフのデータがまだありません。");
  });
});

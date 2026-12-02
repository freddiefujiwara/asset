import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import AssetHistoryChart from "./AssetHistoryChart.vue";

const points = [
  { date: "2014-09-30", total: 1200000, categories: {} },
  { date: "2020-01-31", total: 30000000, categories: {} },
  { date: "2026-12-02", total: 78270686, categories: {} },
];

describe("AssetHistoryChart", () => {
  it("renders the total line with year and oku axis labels", () => {
    const wrapper = mount(AssetHistoryChart, { props: { points } });
    const line = wrapper.find("polyline");
    expect(line.exists()).toBe(true);
    expect(line.attributes("points").split(" ")).toHaveLength(3);
    const yLabels = wrapper.findAll("text.asset-history-y-axis-label");
    expect(yLabels.length).toBeGreaterThan(0);
    expect(yLabels.map((label) => label.text())).toContain("0.0億円");
    const xLabels = wrapper.findAll("text").map((label) => label.text());
    expect(xLabels).toContain("2014年");
    expect(xLabels).toContain("2026年");
  });

  it("shows a placeholder when there are no points", () => {
    const wrapper = mount(AssetHistoryChart, { props: { points: [] } });
    expect(wrapper.find("svg").exists()).toBe(false);
    expect(wrapper.text()).toContain("グラフのデータがまだありません");
  });
});

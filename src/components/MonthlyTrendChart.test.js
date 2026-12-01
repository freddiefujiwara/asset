import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import MonthlyTrendChart from "./MonthlyTrendChart.vue";

const rows = [
  { month: "2025-12", income: 900000, expense: 400000, net: 500000 },
  { month: "2026-01", income: 1000000, expense: 1200000, net: -200000 },
];

describe("MonthlyTrendChart", () => {
  it("renders bars, the net line, axis labels and the legend", () => {
    const wrapper = mount(MonthlyTrendChart, {
      props: { rows, selectedMonth: "2026-01" },
    });
    expect(wrapper.findAll("polyline")).toHaveLength(1);
    expect(wrapper.text()).toContain("収入");
    expect(wrapper.text()).toContain("支出合計");
    expect(wrapper.text()).toContain("純収支");
    expect(wrapper.text()).toContain("2025/12");
    expect(wrapper.text()).toContain("2026/1");
    // マイナスの純収支があるため、縦軸はマイナス側（-50万円）まで出る。
    expect(wrapper.text()).toContain("-50万円");
  });

  it("emits select with the month when a slot is tapped", async () => {
    const wrapper = mount(MonthlyTrendChart, {
      props: { rows, selectedMonth: "2026-01" },
    });
    const hitAreas = wrapper.findAll("rect").filter((rect) => rect.find("title").exists());
    expect(hitAreas).toHaveLength(2);
    await hitAreas[0].trigger("click");
    expect(wrapper.emitted("select")).toEqual([["2025-12"]]);
  });

  it("shows the empty message without rows", () => {
    const wrapper = mount(MonthlyTrendChart, { props: { rows: [] } });
    expect(wrapper.text()).toContain("グラフのデータがまだありません。");
    expect(wrapper.find("svg").exists()).toBe(false);
  });
});

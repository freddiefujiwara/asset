import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import TrendChart from "./TrendChart.vue";

const lineSeries = [
  { key: "net", label: "純収支", color: "#8b5cf6" },
  { key: "cashOut", label: "支出", color: "#f59e0b" },
];

const rows = [
  { key: "2025-12", label: "2025/12", barPrimary: 900000, barSecondary: 400000, lines: { net: 500000, cashOut: 400000 } },
  { key: "2026-01", label: "2026/1", barPrimary: 1000000, barSecondary: null, lines: { net: -200000, cashOut: null } },
];

const mountChart = (props = {}) =>
  mount(TrendChart, {
    props: {
      rows,
      lineSeries,
      barPrimaryLabel: "収入",
      barSecondaryLabel: "支出合計",
      selectedKey: "2026-01",
      step: 500000,
      ...props,
    },
  });

describe("TrendChart", () => {
  it("renders bars, lines, axis labels and the legend in bar-then-line order", () => {
    const wrapper = mountChart();
    // 棒は値のある分だけ（2行目の barSecondary は null で描かない）。
    const bars = wrapper.findAll("rect").filter((rect) => rect.attributes("fill")?.startsWith("#"));
    expect(bars).toHaveLength(3);
    expect(wrapper.findAll("polyline")).toHaveLength(2);
    expect(wrapper.text()).toContain("2025/12");
    expect(wrapper.text()).toContain("2026/1");
    // マイナスの線があるため、縦軸はマイナス側（-50万円）まで出る。
    expect(wrapper.text()).toContain("-50万円");
    const legend = wrapper.findAll(".legend-item").map((item) => item.text());
    expect(legend).toEqual(["収入", "支出合計", "純収支", "支出"]);
  });

  it("connects line points only where values exist", () => {
    const wrapper = mountChart();
    const polylines = wrapper.findAll("polyline");
    // cashOut は1行目だけ値があるので点は1つ、net は2点。
    expect(polylines[0].attributes("points").trim().split(" ")).toHaveLength(2);
    expect(polylines[1].attributes("points").trim().split(" ")).toHaveLength(1);
  });

  it("emits select with the row key when a slot is tapped", async () => {
    const wrapper = mountChart();
    const hitAreas = wrapper.findAll("rect").filter((rect) => rect.find("title").exists());
    expect(hitAreas).toHaveLength(2);
    await hitAreas[0].trigger("click");
    expect(wrapper.emitted("select")).toEqual([["2025-12"]]);
  });

  it("draws a negative bar below the zero line", () => {
    const wrapper = mountChart({
      rows: [
        { key: "2024", label: "2024", barPrimary: 1000000, barSecondary: -300000, lines: { net: 700000, cashOut: 300000 } },
      ],
      selectedKey: "",
    });
    const bars = wrapper.findAll("rect").filter((rect) => rect.attributes("fill")?.startsWith("#"));
    expect(bars).toHaveLength(2);
    // マイナスの棒はプラスの棒より下（y が大きい）から始まる。
    expect(Number(bars[1].attributes("y"))).toBeGreaterThan(Number(bars[0].attributes("y")));
    expect(wrapper.text()).toContain("-50万円");
  });

  it("shows the empty message without rows", () => {
    const wrapper = mountChart({ rows: [] });
    expect(wrapper.text()).toContain("グラフのデータがまだありません。");
    expect(wrapper.find("svg").exists()).toBe(false);
  });
});

describe("TrendChart privacy", () => {
  it("tags the y-axis labels so privacy mode can hide them", () => {
    const wrapper = mountChart();
    const labels = wrapper.findAll("text.trend-y-axis-label");
    expect(labels.length).toBeGreaterThan(0);
    expect(labels.map((label) => label.text())).toContain("100万円");
  });
});

describe("TrendChart dashed series", () => {
  it("draws the dashed series as a dashed polyline with a dashed legend swatch", () => {
    const wrapper = mountChart({
      lineSeries: [
        { key: "net", label: "純収支", color: "#8b5cf6" },
        { key: "cashOut", label: "支出", color: "#f59e0b", dashed: true },
      ],
    });
    const polylines = wrapper.findAll("polyline");
    expect(polylines[0].attributes("stroke-dasharray")).toBeUndefined();
    expect(polylines[1].attributes("stroke-dasharray")).toBe("5 4");
    const swatches = wrapper.findAll(".legend-item .line");
    expect(swatches[0].attributes("style")).toContain("solid");
    expect(swatches[1].attributes("style")).toContain("dashed");
  });
});

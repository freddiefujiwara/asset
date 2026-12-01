import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import PlStatement from "./PlStatement.vue";

const totals = {
  income: 1000000,
  expense: 600000,
  net: 400000,
  fixed: 300000,
  variable: 200000,
  special: 100000,
};
const averages = {
  income: 900000,
  expense: 500000,
  net: 400000,
  fixed: 250000,
  variable: 200000,
  special: 50000,
};

describe("PlStatement", () => {
  it("renders the month totals with income-based percentages", () => {
    const wrapper = mount(PlStatement, { props: { totals, averages } });
    const text = wrapper.text();
    expect(text).toContain("収入");
    expect(text).toContain("固定費");
    expect(text).toContain("支出合計");
    expect(text).toContain("純収支");
    expect(text).toContain("30.0%");
    expect(text).toContain("60.0%");
    expect(text).toContain("40.0%");
  });

  it("scales the bars to the month income", () => {
    const wrapper = mount(PlStatement, { props: { totals, averages } });
    const widths = wrapper.findAll(".pl-fill").map((el) => el.attributes("style"));
    expect(widths[0]).toContain("width: 100%");
    expect(widths[1]).toContain("width: 30%");
    expect(widths[3]).toContain("width: 10%");
  });

  it("shows a tick at the usual position and the delta per row", () => {
    const wrapper = mount(PlStatement, { props: { totals, averages } });
    const ticks = wrapper.findAll(".pl-tick");
    expect(ticks).toHaveLength(6);
    // いつもの収入 900,000 は、その月の収入 1,000,000 に対して 90% の位置。
    expect(ticks[0].attributes("style")).toContain("left: 90%");
    // 「いつも」は左に控えめに、差だけを右に色付きで出す。
    const usuals = wrapper.findAll(".pl-usual");
    expect(usuals[0].text()).toContain("いつも");
    expect(usuals[0].text()).toContain("¥900,000");
    const diffs = wrapper.findAll(".pl-diff");
    expect(diffs[0].text()).toBe("+¥100,000");
    expect(diffs[0].classes()).toContain("is-good");
    // 固定費は平均より多い＝悪い方向。
    expect(diffs[1].text()).toBe("+¥50,000");
    expect(diffs[1].classes()).toContain("is-bad");
    // 変動費は平均と同じ。
    expect(diffs[2].classes()).toContain("is-same");
    // 純収支も平均と同じ。
    expect(diffs[5].classes()).toContain("is-same");
  });

  it("handles zero income without NaN percentages or ticks", () => {
    const zero = { income: 0, expense: 0, net: 0, fixed: 0, variable: 0, special: 0 };
    const wrapper = mount(PlStatement, { props: { totals: zero, averages: zero } });
    expect(wrapper.text()).toContain("0.0%");
    expect(wrapper.text()).not.toContain("NaN");
    expect(wrapper.findAll(".pl-tick")).toHaveLength(0);
  });
});

import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import PlStatement from "./PlStatement.vue";

const averages = {
  income: 1000000,
  expense: 600000,
  net: 400000,
  fixed: 300000,
  variable: 200000,
  special: 100000,
};

describe("PlStatement", () => {
  it("renders the P/L rows with income-based percentages", () => {
    const wrapper = mount(PlStatement, { props: { averages } });
    const text = wrapper.text();
    expect(text).toContain("収入");
    expect(text).toContain("固定費");
    expect(text).toContain("支出合計");
    expect(text).toContain("純収支");
    expect(text).toContain("30.0%");
    expect(text).toContain("60.0%");
    expect(text).toContain("40.0%");
  });

  it("scales the bars to income", () => {
    const wrapper = mount(PlStatement, { props: { averages } });
    const widths = wrapper.findAll(".pl-fill").map((el) => el.attributes("style"));
    expect(widths[0]).toContain("width: 100%");
    expect(widths[1]).toContain("width: 30%");
    expect(widths[3]).toContain("width: 10%");
  });

  it("handles zero income without NaN percentages", () => {
    const wrapper = mount(PlStatement, {
      props: {
        averages: { income: 0, expense: 0, net: 0, fixed: 0, variable: 0, special: 0 },
      },
    });
    expect(wrapper.text()).toContain("0.0%");
    expect(wrapper.text()).not.toContain("NaN");
  });
});

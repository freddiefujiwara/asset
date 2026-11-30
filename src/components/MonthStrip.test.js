import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import MonthStrip from "./MonthStrip.vue";

describe("MonthStrip", () => {
  const months = [
    { month: "2026-10", expense: 400000 },
    { month: "2026-11", expense: 600000 },
    { month: "2026-12", expense: 200000 },
  ];

  it("renders a bar per month, marks the selected one, and draws the average line", () => {
    const wrapper = mount(MonthStrip, {
      props: { months, selected: "2026-11", average: 500000 },
    });
    expect(wrapper.findAll(".month-cell")).toHaveLength(3);
    expect(wrapper.findAll(".month-cell")[1].classes()).toContain("is-selected");
    expect(wrapper.find(".month-average-line").exists()).toBe(true);
    const bars = wrapper.findAll(".month-bar");
    expect(bars[1].attributes("style")).toContain("height: 100%");
  });

  it("emits select with the clicked month", async () => {
    const wrapper = mount(MonthStrip, { props: { months, selected: "", average: 0 } });
    await wrapper.findAll(".month-cell")[0].trigger("click");
    expect(wrapper.emitted("select")[0][0]).toBe("2026-10");
  });
});

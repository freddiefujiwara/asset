import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import DeviationBars from "./DeviationBars.vue";

describe("DeviationBars", () => {
  const categories = [
    { label: "食費", monthYen: 120000, averageYen: 80000, diffYen: 40000 },
    { label: "交通費", monthYen: 10000, averageYen: 30000, diffYen: -20000 },
    { label: "保険", monthYen: 4000, averageYen: 4000, diffYen: 0 },
  ];

  it("renders only non-zero differences, scaled to the largest", () => {
    const wrapper = mount(DeviationBars, { props: { categories } });
    const rows = wrapper.findAll(".deviation-row");
    expect(rows).toHaveLength(2);
    const fills = wrapper.findAll(".deviation-fill");
    expect(fills[0].attributes("style")).toContain("left: 50%");
    expect(fills[0].attributes("style")).toContain("width: 50%");
    expect(fills[1].attributes("style")).toContain("right: 50%");
    expect(fills[1].attributes("style")).toContain("width: 25%");
    expect(wrapper.text()).toContain("+");
  });

  it("emits select with the clicked category", async () => {
    const wrapper = mount(DeviationBars, { props: { categories } });
    await wrapper.findAll(".deviation-row")[0].trigger("click");
    expect(wrapper.emitted("select")[0][0]).toEqual(categories[0]);
  });
});

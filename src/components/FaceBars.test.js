import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import FaceBars from "./FaceBars.vue";

describe("FaceBars", () => {
  const faces = [
    { label: "住宅/ローン返済", large: "住宅", small: "ローン返済", monthlyAvgYen: 60000, activeMonths: 12 },
    { label: "保険/医療保険", large: "保険", small: "医療保険", monthlyAvgYen: 30000, activeMonths: 11 },
  ];

  it("renders bars scaled to the largest face", () => {
    const wrapper = mount(FaceBars, { props: { faces, monthsCount: 12 } });
    const fills = wrapper.findAll(".face-fill");
    expect(fills).toHaveLength(2);
    expect(fills[0].attributes("style")).toContain("width: 100%");
    expect(fills[1].attributes("style")).toContain("width: 50%");
    expect(wrapper.text()).toContain("12か月中11か月");
  });

  it("emits select with the clicked face", async () => {
    const wrapper = mount(FaceBars, { props: { faces, monthsCount: 12 } });
    await wrapper.findAll(".face-row")[1].trigger("click");
    expect(wrapper.emitted("select")[0][0]).toEqual(faces[1]);
  });
});

import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import FaceBars from "./FaceBars.vue";

describe("FaceBars", () => {
  const faces = [
    { label: "住宅/ローン返済", large: "住宅", small: "ローン返済", monthYen: 60000, averageYen: 50000, diffYen: 10000 },
    { label: "保険/医療保険", large: "保険", small: "医療保険", monthYen: 30000, averageYen: 40000, diffYen: -10000 },
  ];

  it("renders bars scaled to the largest of month and average, with a tick at the average", () => {
    const wrapper = mount(FaceBars, { props: { faces } });
    const fills = wrapper.findAll(".face-fill");
    expect(fills).toHaveLength(2);
    expect(fills[0].attributes("style")).toContain("width: 100%");
    expect(fills[1].attributes("style")).toContain("width: 50%");
    const ticks = wrapper.findAll(".face-tick");
    expect(ticks[0].attributes("style")).toContain("left: 83.3333");
    expect(ticks[1].attributes("style")).toContain("left: 66.6667");
    expect(wrapper.text()).toContain("いつも ¥50,000");
  });

  it("colors the delta by direction (expenses: over is bad)", () => {
    const wrapper = mount(FaceBars, { props: { faces } });
    const deltas = wrapper.findAll(".face-delta");
    expect(deltas[0].text()).toContain("+¥10,000");
    expect(deltas[0].classes()).toContain("is-bad");
    expect(deltas[1].text()).toContain("-¥10,000");
    expect(deltas[1].classes()).toContain("is-good");
  });

  it("inverts the delta colors for income faces", () => {
    const wrapper = mount(FaceBars, { props: { faces, invert: true } });
    const deltas = wrapper.findAll(".face-delta");
    expect(deltas[0].classes()).toContain("is-good");
    expect(deltas[1].classes()).toContain("is-bad");
  });

  it("marks an unchanged face as same and hides the tick without an average", () => {
    const wrapper = mount(FaceBars, {
      props: {
        faces: [
          { label: "通信費/情報サービス", large: "通信費", small: "情報サービス", monthYen: 990, averageYen: 0, diffYen: 990 },
          { label: "食費/食料品", large: "食費", small: "食料品", monthYen: 5000, averageYen: 5000, diffYen: 0 },
        ],
      },
    });
    expect(wrapper.findAll(".face-tick")).toHaveLength(1);
    expect(wrapper.findAll(".face-delta")[1].classes()).toContain("is-same");
  });

  it("emits select with the clicked face", async () => {
    const wrapper = mount(FaceBars, { props: { faces } });
    await wrapper.findAll(".face-row")[1].trigger("click");
    expect(wrapper.emitted("select")[0][0]).toEqual(faces[1]);
  });
});

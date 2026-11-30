import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import CompositionBar from "./CompositionBar.vue";

describe("CompositionBar", () => {
  it("renders segments by proportion and hides zero values", () => {
    const wrapper = mount(CompositionBar, {
      props: {
        segments: [
          { label: "固定費", value: 300, color: "#38bdf8" },
          { label: "変動費", value: 100, color: "#f59e0b" },
          { label: "特別な支出", value: 0, color: "#a855f7" },
        ],
      },
    });
    const segments = wrapper.findAll(".composition-segment");
    expect(segments).toHaveLength(2);
    expect(segments[0].attributes("style")).toContain("width: 75%");
    expect(segments[1].attributes("style")).toContain("width: 25%");
    expect(wrapper.findAll(".composition-legend li")).toHaveLength(2);
  });

  it("renders nothing for empty segments", () => {
    const wrapper = mount(CompositionBar, { props: { segments: [] } });
    expect(wrapper.findAll(".composition-segment")).toHaveLength(0);
  });
});

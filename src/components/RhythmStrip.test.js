import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import RhythmStrip from "./RhythmStrip.vue";

describe("RhythmStrip", () => {
  const rhythm = [
    { month: "2026-10", items: [{ name: "学費", amountYen: 50000, category: "教養・教育/学費" }] },
    { month: "2026-11", items: [{ name: "定期券", amountYen: 160000, category: "交通費/電車" }] },
    { month: "2026-12", items: [] },
  ];

  it("focuses the biggest month and captions its top expense", () => {
    const wrapper = mount(RhythmStrip, { props: { rhythm } });
    expect(wrapper.findAll(".rhythm-column")).toHaveLength(3);
    expect(wrapper.find(".rhythm-caption").text()).toContain("定期券");
    const bars = wrapper.findAll(".rhythm-bar");
    expect(bars[1].attributes("style")).toContain("height: 100%");
  });

  it("emits select and moves the caption on click", async () => {
    const wrapper = mount(RhythmStrip, { props: { rhythm } });
    await wrapper.findAll(".rhythm-column")[0].trigger("click");
    expect(wrapper.emitted("select")[0][0]).toBe("2026-10");
    expect(wrapper.find(".rhythm-caption").text()).toContain("学費");
    await wrapper.findAll(".rhythm-column")[2].trigger("click");
    expect(wrapper.find(".rhythm-caption").text()).toContain("大きな支出はありません");
  });

  it("emits jump with the focused month from the caption button", async () => {
    const wrapper = mount(RhythmStrip, { props: { rhythm } });
    await wrapper.find(".rhythm-jump").trigger("click");
    expect(wrapper.emitted("jump")[0][0]).toBe("2026-11");
  });
});

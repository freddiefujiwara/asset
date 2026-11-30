import { describe, it, expect, vi } from "vitest";
import { mount } from "@vue/test-utils";
import DrillPanel from "./DrillPanel.vue";

// jsdom には scrollIntoView が無いので、開いたときのスクロールは無効化する。
Element.prototype.scrollIntoView = vi.fn();

describe("DrillPanel", () => {
  const entries = [
    { date: "2026-11-03", name: "定期券", amountYen: 160000 },
    { date: "2026-11-10", name: "電車", amountYen: 1000 },
  ];

  it("renders the summary with the average difference and entry bars", () => {
    const wrapper = mount(DrillPanel, {
      props: { title: "2026年11月 交通費の明細", entries, totalYen: 161000, averageYen: 50000 },
    });
    expect(wrapper.find(".drill-title").text()).toBe("2026年11月 交通費の明細");
    expect(wrapper.find(".drill-summary").text()).toContain("2件");
    expect(wrapper.find(".drill-summary").text()).toContain("差");
    const fills = wrapper.findAll(".drill-fill");
    expect(fills[0].attributes("style")).toContain("width: 100%");
  });

  it("emits close and open-detail", async () => {
    const wrapper = mount(DrillPanel, { props: { title: "t", entries, totalYen: 161000 } });
    await wrapper.find(".drill-close").trigger("click");
    expect(wrapper.emitted("close")).toHaveLength(1);
    await wrapper.find(".drill-open-detail").trigger("click");
    expect(wrapper.emitted("open-detail")).toHaveLength(1);
  });

  it("shows an empty message when there are no entries", () => {
    const wrapper = mount(DrillPanel, { props: { title: "t", entries: [], totalYen: 0 } });
    expect(wrapper.text()).toContain("該当の明細はありません");
  });
});

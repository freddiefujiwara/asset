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
  it("marks the usual and delta amounts for privacy masking", () => {
    const wrapper = mount(PlStatement, { props: { totals, averages } });
    const usual = wrapper.findAll(".pl-usual");
    const diff = wrapper.findAll(".pl-diff");
    expect(usual.length).toBeGreaterThan(0);
    expect(diff.length).toBeGreaterThan(0);
    for (const el of [...usual, ...diff]) {
      expect(el.classes()).toContain("amount-value");
    }
  });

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

describe("PlStatement accordion details", () => {
  const details = {
    income: [{ label: "給与", monthYen: 800_000, averageYen: 700_000, diffYen: 100_000 }],
    fixed: [
      { label: "住宅/ローン返済", monthYen: 200_000, averageYen: 180_000, diffYen: 20_000 },
      { label: "通信費/携帯", monthYen: 5_000, averageYen: 6_000, diffYen: -1_000 },
    ],
    variable: [],
    special: [],
  };

  it("内訳を渡さない場合は開閉できない", () => {
    const wrapper = mount(PlStatement, { props: { totals, averages } });
    expect(wrapper.find(".pl-chevron").exists()).toBe(false);
  });

  it("区分の行を押すとカテゴリ別内訳が開き、もう一度押すと閉じる", async () => {
    const wrapper = mount(PlStatement, { props: { totals, averages, details } });
    expect(wrapper.find(".pl-detail").exists()).toBe(false);
    const rows = wrapper.findAll(".pl-row");
    await rows[1].trigger("click"); // 固定費
    const detail = wrapper.find(".pl-detail");
    expect(detail.exists()).toBe(true);
    expect(detail.text()).toContain("住宅/ローン返済");
    expect(detail.text()).toContain("¥200,000");
    expect(detail.text()).toContain("いつも");
    const diffs = detail.findAll(".pl-diff");
    // 固定費がいつもより多いのは悪い方向、いつもより少ないのは良い方向。
    expect(diffs[0].text()).toBe("+¥20,000");
    expect(diffs[0].classes()).toContain("is-bad");
    expect(diffs[1].text()).toBe("-¥1,000");
    expect(diffs[1].classes()).toContain("is-good");
    await rows[1].trigger("click");
    expect(wrapper.find(".pl-detail").exists()).toBe(false);
    expect(wrapper.emitted("update:expandedKey")).toEqual([["fixed"], [""]]);
  });

  it("内訳が空の区分ではその旨を出す", async () => {
    const wrapper = mount(PlStatement, { props: { totals, averages, details } });
    const rows = wrapper.findAll(".pl-row");
    await rows[2].trigger("click"); // 変動費
    expect(wrapper.find(".pl-detail").text()).toContain("この月の内訳はありません");
  });

  it("合計と純収支の行は開閉できない", async () => {
    const wrapper = mount(PlStatement, { props: { totals, averages, details } });
    const rows = wrapper.findAll(".pl-row");
    await rows[4].trigger("click"); // 支出合計
    await rows[5].trigger("click"); // 純収支
    expect(wrapper.find(".pl-detail").exists()).toBe(false);
  });
});

describe("PlStatement category select", () => {
  const details = {
    fixed: [{ label: "住宅/ローン返済", monthYen: 200_000, averageYen: 180_000, diffYen: 20_000 }],
  };

  it("カテゴリを押すと select で区分とラベルを渡す", async () => {
    const wrapper = mount(PlStatement, { props: { totals, averages, details } });
    const rows = wrapper.findAll(".pl-row");
    await rows[1].trigger("click"); // 固定費を開く
    const cats = wrapper.findAll(".pl-cat");
    expect(cats).toHaveLength(1);
    await cats[0].trigger("click");
    expect(wrapper.emitted("select")).toEqual([[{ section: "fixed", label: "住宅/ローン返済" }]]);
  });
});

describe("PlStatement controlled expandedKey", () => {
  const details = {
    fixed: [{ label: "住宅/ローン返済", monthYen: 200_000, averageYen: 180_000, diffYen: 20_000 }],
    variable: [],
  };

  it("expandedKey を渡すと最初から開き、付け替えると追随する", async () => {
    const wrapper = mount(PlStatement, { props: { totals, averages, details, expandedKey: "fixed" } });
    expect(wrapper.find(".pl-detail").text()).toContain("住宅/ローン返済");
    await wrapper.setProps({ expandedKey: "variable" });
    expect(wrapper.find(".pl-detail").text()).toContain("この月の内訳はありません");
    await wrapper.setProps({ expandedKey: "" });
    expect(wrapper.find(".pl-detail").exists()).toBe(false);
    // undefined に戻しても（同期なしの使い方）表示は変わらない。
    await wrapper.setProps({ expandedKey: undefined });
    expect(wrapper.find(".pl-detail").exists()).toBe(false);
  });
});

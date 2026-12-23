import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import CashFlowTable from "@/components/CashFlowTable.vue";
import SideFireFlowChart from "@/components/SideFireFlowChart.vue";

describe("CashFlowTable", () => {
  const items = [
    { id: "1", date: "2026-01-01", amount: 1000, name: "収入", category: "収入/給与", isTransfer: false },
    { date: "2026-01-02", amount: -500, name: "支出", category: "", isTransfer: false },
    { id: "3", date: "2026-01-03", amount: 200, name: "振替", category: "振替", isTransfer: true },
  ];
  it("renders rows and sort icons, emits sort toggles", async () => {
    const w = mount(CashFlowTable, { props: { items } });
    expect(w.text()).toContain("未分類");
    expect(w.text()).toContain("✔");
    expect(w.findAll("td.is-positive")).toHaveLength(1);
    expect(w.findAll("td.is-negative")).toHaveLength(1);
    for (const b of w.findAll(".sort-button")) await b.trigger("click");
    expect(w.emitted("sort")).toEqual([
      [{ key: "date", order: "asc" }],
      [{ key: "amount", order: "asc" }],
      [{ key: "name", order: "asc" }],
      [{ key: "category", order: "asc" }],
      [{ key: "isTransfer", order: "asc" }],
    ]);
    const w2 = mount(CashFlowTable, { props: { items, sortKey: "date", sortOrder: "asc" } });
    expect(w2.findAll(".sort-button")[0].text()).toContain("↑");
    await w2.findAll(".sort-button")[0].trigger("click");
    expect(w2.emitted("sort")).toEqual([[{ key: "date", order: "desc" }]]);
    await w2.findAll(".sort-button")[1].trigger("click");
    expect(w2.emitted("sort")[1]).toEqual([{ key: "amount", order: "asc" }]);
    const w3 = mount(CashFlowTable, { props: { items, sortKey: "amount", sortOrder: "desc" } });
    expect(w3.findAll(".sort-button")[1].text()).toContain("↓");
    await w3.findAll(".sort-button")[1].trigger("click");
    expect(w3.emitted("sort")).toEqual([[{ key: "amount", order: "asc" }]]);
  });
  it("renders empty state", () => {
    expect(mount(CashFlowTable, { props: { items: [] } }).text()).toContain("該当する明細はありません");
  });
});

describe("SideFireFlowChart", () => {
  const row = (age, assetsYen, extra = {}) => ({
    age,
    assetsYen,
    userSalary: 5000000,
    spouseSalary: 2000000,
    side: 1000000,
    pension: 0,
    withdrawal: 0,
    fixed: 2000000,
    living: 3000000,
    special: 0,
    tax: 1000000,
    surplus: 2000000,
    ...extra,
  });
  it("renders bars, ticks, legend and tooltip selection", async () => {
    const flow = [
      row(40, 30000000),
      row(50, 150000000, { pension: 2000000, withdrawal: 1000000, special: 500000, userSalary: 0 }),
      row(60, 0, { userSalary: 0, spouseSalary: 0, side: 0, fixed: 0, living: 0, tax: 0, surplus: 0 }),
    ];
    const w = mount(SideFireFlowChart, { props: { flow } });
    expect(w.find("svg").exists()).toBe(true);
    expect(w.text()).toContain("40歳");
    expect(w.text()).toContain("年末資産");
    expect(w.find("polyline.asset-line").exists()).toBe(true);
    const hits = w.findAll("rect.hit-area");
    expect(hits).toHaveLength(3);
    await hits[1].trigger("click");
    expect(w.find(".flow-tooltip").text()).toContain("50歳の内訳");
    expect(w.find(".selected-mark").exists()).toBe(true);
    await hits[1].trigger("click");
    expect(w.find(".flow-tooltip").exists()).toBe(false);
    // changing flow clears selection
    await hits[0].trigger("click");
    expect(w.find(".flow-tooltip").exists()).toBe(true);
    await w.setProps({ flow: [row(41, 10000000)] });
    await nextTick();
    expect(w.find(".flow-tooltip").exists()).toBe(false);
  });
  it("handles empty / zero / huge flows", async () => {
    expect(mount(SideFireFlowChart).text()).toContain("データがありません");
    const zero = mount(SideFireFlowChart, { props: { flow: [{ age: 45 }] } });
    expect(zero.find("svg").exists()).toBe(true);
    expect(zero.find("polyline").exists()).toBe(false);
    await zero.find("rect.hit-area").trigger("click");
    expect(zero.find(".flow-tooltip").text()).toContain("45歳の内訳（年末資産 0万円）");
    const huge = mount(SideFireFlowChart, {
      props: {
        flow: [
          row(50, 123456789, { userSalary: 60000000 }),
          row(51, 250000000, { userSalary: 0, fixed: 70000000 }),
        ],
      },
    });
    expect(huge.text()).toContain("億");
    const frac = mount(SideFireFlowChart, { props: { flow: [row(50, 150000000)] } });
    expect(frac.text()).toContain("1.5億");
    const huge2 = mount(SideFireFlowChart, {
      props: { flow: [row(50, 900000000, { userSalary: 400000000 }), { age: 51 }] },
    });
    expect(huge2.find("polyline.asset-line").exists()).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { buildAssetHistory } from "./assetHistory";

describe("buildAssetHistory", () => {
  it("returns an empty array for non-array input", () => {
    expect(buildAssetHistory(null)).toEqual([]);
    expect(buildAssetHistory(undefined)).toEqual([]);
    expect(buildAssetHistory("rows")).toEqual([]);
  });

  it("converts string amounts to numbers and sorts by date ascending", () => {
    const rows = [
      { "日付": "2026-12-02", "合計": "78,270,686", "預金・現金": "7,445,481", "投資信託": "50,057,531" },
      { "日付": "2014-09-30", "合計": "1200000", "預金・現金": "1200000", "投資信託": "" },
    ];
    expect(buildAssetHistory(rows)).toEqual([
      { date: "2014-09-30", total: 1200000, categories: { "預金・現金": 1200000, "投資信託": 0 } },
      { date: "2026-12-02", total: 78270686, categories: { "預金・現金": 7445481, "投資信託": 50057531 } },
    ]);
  });

  it("drops rows without a valid date or an empty total", () => {
    const rows = [
      null,
      "not-a-row",
      { "日付": "2026/12/02", "合計": "100" },
      { "合計": "100" },
      { "日付": 20261202, "合計": "100" },
      { "日付": "2026-12-02", "合計": "" },
      { "日付": "2026-12-02" },
      { "日付": "2026-12-01", "合計": "500" },
    ];
    expect(buildAssetHistory(rows)).toEqual([
      { date: "2026-12-01", total: 500, categories: {} },
    ]);
  });

  it("also reads the English column names (date / total)", () => {
    const rows = [
      { date: "2026-12-02", total: "78,270,686", deposit: "7,445,481", fund: "50,057,531" },
      { date: "2014-09-30", total: 1200000, deposit: 1200000 },
    ];
    expect(buildAssetHistory(rows)).toEqual([
      { date: "2014-09-30", total: 1200000, categories: { deposit: 1200000 } },
      { date: "2026-12-02", total: 78270686, categories: { deposit: 7445481, fund: 50057531 } },
    ]);
  });

  it("keeps rows that share the same date in input order", () => {
    const rows = [
      { "日付": "2026-12-02", "合計": "200" },
      { "日付": "2026-12-02", "合計": "100" },
    ];
    expect(buildAssetHistory(rows).map((point) => point.total)).toEqual([200, 100]);
  });

  it("accepts numeric cell values as well as strings", () => {
    expect(buildAssetHistory([{ "日付": "2026-12-02", "合計": 1234 }])).toEqual([
      { date: "2026-12-02", total: 1234, categories: {} },
    ]);
  });
});

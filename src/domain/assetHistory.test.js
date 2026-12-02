import { describe, expect, it } from "vitest";
import {
  ASSET_COMPOSITION_CATEGORIES,
  buildAssetHistory,
  buildMonthlyAssetComposition,
} from "./assetHistory";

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

describe("buildMonthlyAssetComposition", () => {
  it("reduces daily points to the last day of each month with English keys", () => {
    const points = buildAssetHistory([
      { date: "2026-11-30", total: "300", deposit: "100", fund: "200" },
      { date: "2026-12-01", total: "310", deposit: "110", fund: "200" },
      { date: "2026-12-02", total: "330", deposit: "120", fund: "210" },
    ]);
    expect(buildMonthlyAssetComposition(points)).toEqual([
      {
        month: "2026-11",
        total: 300,
        segments: { deposit: 100, stock: 0, fund: 200, pension: 0, crypto: 0, point: 0 },
      },
      {
        month: "2026-12",
        total: 330,
        segments: { deposit: 120, stock: 0, fund: 210, pension: 0, crypto: 0, point: 0 },
      },
    ]);
  });

  it("reads the Japanese Money Forward column names", () => {
    const points = buildAssetHistory([
      { "日付": "2014-09-30", "合計": "1200000", "預金・現金": "1200000", "株式(現物)": "0", "投資信託": "0", "年金": "0", "暗号資産": "0", "ポイント": "0" },
    ]);
    const monthly = buildMonthlyAssetComposition(points);
    expect(monthly).toHaveLength(1);
    expect(monthly[0].segments.deposit).toBe(1200000);
    expect(monthly[0].total).toBe(1200000);
  });

  it("clamps negative values, skips months without categories and bad dates", () => {
    const monthly = buildMonthlyAssetComposition([
      { date: "2026-01-31", total: 0, categories: { deposit: -50, fund: 100 } },
      { date: "2026-02-28", total: 0, categories: {} },
      { date: "2026-03-31", total: 5 },
      { date: "bad", total: 0, categories: { deposit: 1 } },
      null,
    ]);
    expect(monthly).toEqual([
      {
        month: "2026-01",
        total: 100,
        segments: { deposit: 0, stock: 0, fund: 100, pension: 0, crypto: 0, point: 0 },
      },
    ]);
    expect(buildMonthlyAssetComposition(null)).toEqual([]);
    expect(buildMonthlyAssetComposition(undefined)).toEqual([]);
  });

  it("exposes the six category definitions with labels and colors", () => {
    expect(ASSET_COMPOSITION_CATEGORIES.map((def) => def.label)).toEqual([
      "預金・現金",
      "株式",
      "投資信託",
      "年金",
      "暗号資産",
      "ポイント",
    ]);
  });
});

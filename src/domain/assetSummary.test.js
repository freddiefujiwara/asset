import { describe, it, expect } from "vitest";
import { buildAssetSegments } from "./assetSummary";

describe("buildAssetSegments", () => {
  const categoryCards = [
    { key: "cashLike", amountYen: 7000000 },
    { key: "stocks", amountYen: 17000000 },
    { key: "funds", amountYen: 49000000 },
    { key: "pensions", amountYen: 3500000 },
    { key: "points", amountYen: 1500000 },
  ];

  it("builds the three segments with the shared university fund setting", () => {
    const segments = buildAssetSegments({ totalAssetsYen: 78000000, categoryCards });
    expect(segments.totalAssetsYen).toBe(78000000);
    expect(segments.universityFundYen).toBe(9000000);
    expect(segments.fireTargetAssetsYen).toBe(69000000);
    expect(segments.ageLockedYen).toBe(3500000);
    expect(segments.usableBefore60Yen).toBe(74500000);
  });

  it("respects a custom university fund and tolerates missing categories", () => {
    const segments = buildAssetSegments({
      totalAssetsYen: 1000000,
      categoryCards: [],
      universityFundYen: 300000,
    });
    expect(segments.fireTargetAssetsYen).toBe(700000);
    expect(segments.ageLockedYen).toBe(0);
    expect(segments.usableBefore60Yen).toBe(1000000);
  });
});



describe("assetSummary edge cases", () => {
  it("treats missing totals and a non-array category list as zero", () => {
    const segments = buildAssetSegments({ totalAssetsYen: undefined, categoryCards: null });
    expect(segments.totalAssetsYen).toBe(0);
    expect(segments.ageLockedYen).toBe(0);
  });

  it("counts an age-locked card without an amount as zero", () => {
    const segments = buildAssetSegments({
      totalAssetsYen: 1000000,
      categoryCards: [{ key: "pensions" }],
    });
    expect(segments.ageLockedYen).toBe(0);
    expect(segments.usableBefore60Yen).toBe(1000000);
  });

});

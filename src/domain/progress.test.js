import { describe, expect, it } from "vitest";
import { getUniversityFundYen } from "./familyConfig";
import {
  ASSET_GOAL_YEN,
  ageAtSnapshotMonth,
  buildAssetGoals,
  buildFireProgress,
  buildGoalChartData,
  buildProjectionTrend,
  computeFireTargetAssetsYen,
  projectLiabilitiesYen,
  selectProgressFocus,
} from "./progress";

// 1980-01-01 生まれ、2030-01（50歳）開始の前提。テスト用の架空の数値。
const baseInputs = {
  startMonthKey: "2030-01",
  userBirthDate: "1980-01-01",
  totalAssetsYen: 59000000,
  fireAssetsYen: 50000000,
  userSalaryAnnualYen: 12000000,
  spouseSalaryAnnualYen: 1200000,
  spouseWorkEndMonthKey: "2027-12",
  spendingAnnualYen: 6000000,
  spendingBasis: [],
  mortgageMonthlyYen: 60000,
  educationMonthlyYen: 100000,
  mortgagePayoffMonthKey: "2044-06",
  daughterIndependenceMonthKey: "2039-04",
};

const portfolio = {
  totals: { assetsYen: 59000000, liabilitiesYen: 11500000, netWorthYen: 47500000 },
};

// 進捗の仕組み自体を検証するテストでは、安全策（物価上昇・支出の安全余裕）を
// 切って単純な計算にする。安全策の効きは sideFire.test.js で検証する。
const NO_SAFETY = { inflationRate: 0, spendingSafetyMarginRate: 0 };

describe("selectProgressFocus", () => {
  it("promotes the full FIRE once the side FIRE is achieved", () => {
    expect(
      selectProgressFocus({
        side: { alreadyReached: true },
        full: { alreadyReached: false },
      }),
    ).toMatchObject({ focus: "full", primaryKind: "full", secondaryKind: "side" });
  });

  it("reports both when both are achieved", () => {
    expect(
      selectProgressFocus({
        side: { alreadyReached: true },
        full: { alreadyReached: true },
      }),
    ).toMatchObject({ focus: "both", primaryKind: null });
  });

  it("defaults to the side FIRE", () => {
    expect(selectProgressFocus({})).toMatchObject({
      focus: "side",
      primaryKind: "side",
      secondaryKind: "full",
      sideAchieved: false,
      fullAchieved: false,
    });
  });
});

describe("computeFireTargetAssetsYen", () => {
  it("subtracts the university fund from total assets", () => {
    expect(computeFireTargetAssetsYen(portfolio, 9000000)).toBe(50000000);
    expect(computeFireTargetAssetsYen(portfolio)).toBe(59000000 - getUniversityFundYen());
  });

  it("never goes negative and tolerates a missing portfolio", () => {
    expect(computeFireTargetAssetsYen(portfolio, 999999999)).toBe(0);
    expect(computeFireTargetAssetsYen(null, 9000000)).toBe(0);
  });
});

describe("buildFireProgress", () => {
  it("derives side and full runs from the new engine", () => {
    const progress = buildFireProgress({ inputs: baseInputs, annualReturnRate: 0, ...NO_SAFETY });
    expect(progress.totalAssetsYen).toBe(59000000);
    expect(progress.fireTargetAssetsYen).toBe(50000000);
    expect(progress.universityFundYen).toBe(9000000);
    expect(progress.sideFireAnnualIncomeYen).toBe(3600000); // ダミー設定の前提額
    // サイド収入がある分、サイドFIREの方が早く届く。
    expect(progress.side.reached).toBe(true);
    expect(progress.full.reached).toBe(true);
    expect(progress.side.monthsToReach).toBeLessThan(progress.full.monthsToReach);
    expect(progress.side.requiredAssetsYen).toBeGreaterThan(50000000);
    expect(progress.side.progressRate).toBeCloseTo(
      50000000 / progress.side.requiredAssetsYen,
    );
    expect(progress.side.gapYen).toBe(progress.side.requiredAssetsYen - 50000000);
    expect(progress.focus.focus).toBe("side");
  });

  it("marks both as achieved when graduation is possible right away", () => {
    const rich = { ...baseInputs, totalAssetsYen: 509000000, fireAssetsYen: 500000000 };
    const progress = buildFireProgress({ inputs: rich, annualReturnRate: 0 });
    expect(progress.side).toMatchObject({
      alreadyReached: true,
      monthsToReach: 0,
      requiredAssetsYen: 500000000,
      progressRate: 1,
      gapYen: 0,
    });
    expect(progress.full.alreadyReached).toBe(true);
    expect(progress.focus.focus).toBe("both");
  });

  it("reports unreachable runs with nulls", () => {
    const poor = {
      ...baseInputs,
      totalAssetsYen: 0,
      fireAssetsYen: 0,
      userSalaryAnnualYen: 3000000,
    };
    const progress = buildFireProgress({ inputs: poor, annualReturnRate: 0 });
    expect(progress.side).toEqual({
      reached: false,
      alreadyReached: false,
      monthsToReach: null,
      requiredAssetsYen: null,
      progressRate: null,
      gapYen: null,
    });
    expect(progress.full.reached).toBe(false);
  });

  it("returns a null progress rate when no assets are required", () => {
    // 給与＝支出で資産は増えず、62歳以降は年金が支出を上回るため、
    // 62歳卒業なら資産0でも持つ。必要資産は0になる。
    const zero = {
      ...baseInputs,
      totalAssetsYen: 0,
      fireAssetsYen: 0,
      userSalaryAnnualYen: 1800000,
      spouseSalaryAnnualYen: 0,
      spendingAnnualYen: 1800000,
      mortgageMonthlyYen: 0,
      educationMonthlyYen: 0,
      mortgagePayoffMonthKey: null,
      daughterIndependenceMonthKey: null,
    };
    const progress = buildFireProgress({ inputs: zero, annualReturnRate: 0, ...NO_SAFETY });
    expect(progress.full.reached).toBe(true);
    expect(progress.full.monthsToReach).toBeGreaterThan(0);
    expect(progress.full.requiredAssetsYen).toBe(0);
    expect(progress.full.progressRate).toBeNull();
    expect(progress.full.gapYen).toBe(0);
  });
});

describe("projectLiabilitiesYen", () => {
  const base = {
    currentLiabilitiesYen: 11500000,
    mortgageMonthlyPayment: 60000,
    mortgagePayoffDate: "2032-01",
    startMonthKey: "2030-01",
  };

  it("amortizes the mortgage part and keeps the rest constant", () => {
    // 残り25か月 × 6万円 = 150万円がローン相当、残り1,000万円は一定。
    expect(projectLiabilitiesYen({ ...base, monthOffset: 0 })).toBe(11500000);
    expect(projectLiabilitiesYen({ ...base, monthOffset: 10 })).toBe(10900000);
    expect(projectLiabilitiesYen({ ...base, monthOffset: 25 })).toBe(10000000);
    expect(projectLiabilitiesYen({ ...base, monthOffset: 100 })).toBe(10000000);
  });

  it("tolerates missing values", () => {
    expect(projectLiabilitiesYen({})).toBe(0);
  });

  it("keeps the total constant without a mortgage schedule", () => {
    expect(projectLiabilitiesYen({ ...base, mortgageMonthlyPayment: 0, monthOffset: 5 })).toBe(11500000);
    expect(projectLiabilitiesYen({ ...base, mortgagePayoffDate: "bad", monthOffset: 5 })).toBe(11500000);
    expect(projectLiabilitiesYen({ ...base, startMonthKey: "bad", monthOffset: 5 })).toBe(11500000);
    expect(projectLiabilitiesYen({ ...base, mortgagePayoffDate: "2029-01", monthOffset: 5 })).toBe(11500000);
  });
});

describe("buildAssetGoals", () => {
  it("projects the 100M goals from the work-phase accumulation", () => {
    const goals = buildAssetGoals({ inputs: baseInputs, portfolio, annualReturnRate: 0, ...NO_SAFETY });
    expect(goals.goalYen).toBe(ASSET_GOAL_YEN);
    expect(goals.netAssetsYen).toBe(47500000);
    // 総資産: 5,900万円 + 月50万円 → 82か月で1億円。
    expect(goals.total).toMatchObject({ reached: true, alreadyReached: false, monthsToReach: 82 });
    expect(goals.total.projectedMonth).toBe("2036-11");
    expect(goals.total.progressRate).toBeCloseTo(0.59);
    // 純資産は負債の減少分だけ総資産より速く増えるが、出発点が低いため到達は遅い。
    expect(goals.net.monthsToReach).toBe(94);
    expect(goals.series[0]).toMatchObject({
      monthOffset: 0,
      monthKey: "2030-01",
      totalAssetsYen: 59000000,
      liabilitiesYen: 11500000,
      netAssetsYen: 47500000,
    });
  });

  it("marks goals already reached", () => {
    const rich = { totals: { assetsYen: 120000000, liabilitiesYen: 0 } };
    const goals = buildAssetGoals({ inputs: baseInputs, portfolio: rich, annualReturnRate: 0 });
    expect(goals.total).toMatchObject({ alreadyReached: true, monthsToReach: 0 });
    expect(goals.net.alreadyReached).toBe(true);
  });

  it("tolerates a missing portfolio", () => {
    const goals = buildAssetGoals({ inputs: baseInputs, portfolio: null, annualReturnRate: 0 });
    expect(goals.totalAssetsYen).toBe(0);
    expect(goals.liabilitiesYen).toBe(0);
    expect(goals.total.progressRate).toBe(0);
  });

  it("reports unreachable goals", () => {
    const draining = {
      ...baseInputs,
      userSalaryAnnualYen: 0,
      spouseSalaryAnnualYen: 0,
    };
    const goals = buildAssetGoals({ inputs: draining, portfolio, annualReturnRate: 0 });
    expect(goals.total).toMatchObject({ reached: false, monthsToReach: null, projectedMonth: null });
    expect(goals.net.reached).toBe(false);
  });
});

describe("ageAtSnapshotMonth", () => {
  it("computes the age at the end of the snapshot month", () => {
    expect(ageAtSnapshotMonth("2030-01")).toBe(50);
    expect(ageAtSnapshotMonth("2029-12")).toBe(49);
    expect(ageAtSnapshotMonth("bad")).toBeNull();
  });
});

describe("buildProjectionTrend", () => {
  it("builds points and a positive delta when the outlook improves", () => {
    const snapshots = [
      { month: "2030-01", totalAssetsYen: 40000000, totalLiabilitiesYen: 11500000 },
      { month: "2030-02", totalAssetsYen: 59000000, totalLiabilitiesYen: 11400000 },
    ];
    const trend = buildProjectionTrend(snapshots, { inputs: baseInputs, annualReturnRate: 0, ...NO_SAFETY });
    expect(trend.hasTrend).toBe(true);
    expect(trend.points).toHaveLength(2);
    expect(trend.points[0].fireTargetAssetsYen).toBe(31000000);
    expect(trend.points[1].full.projectedMonth < trend.points[0].full.projectedMonth).toBe(true);
    expect(trend.delta.full).toBeGreaterThan(0);
    expect(trend.delta.side).not.toBeNull();
  });

  it("uses the snapshot averages when present", () => {
    const snapshots = [
      {
        month: "2030-01",
        totalAssetsYen: 40000000,
        totalLiabilitiesYen: 11500000,
        livingCost12mAvgYen: 400000,
        income12mAvgYen: 900000,
      },
    ];
    const trend = buildProjectionTrend(snapshots, { inputs: baseInputs, annualReturnRate: 0, ...NO_SAFETY });
    expect(trend.hasTrend).toBe(false);
    expect(trend.points[0].full.reached).toBe(true);
    expect(trend.delta).toEqual({ side: null, full: null });
  });

  it("tolerates inputs whose current total assets are zero", () => {
    const zeroInputs = { ...baseInputs, totalAssetsYen: 0, fireAssetsYen: 0 };
    const snapshots = [
      { month: "2030-01", totalAssetsYen: 40000000, totalLiabilitiesYen: 11500000 },
    ];
    const trend = buildProjectionTrend(snapshots, { inputs: zeroInputs, annualReturnRate: 0 });
    expect(trend.points).toHaveLength(1);
    expect(trend.points[0].fireTargetAssetsYen).toBe(40000000);
  });

  it("returns no delta when a projection is missing", () => {
    const poorInputs = { ...baseInputs, userSalaryAnnualYen: 3000000 };
    const snapshots = [
      { month: "2030-01", totalAssetsYen: 0, totalLiabilitiesYen: 0 },
      { month: "2030-02", totalAssetsYen: 0, totalLiabilitiesYen: 0 },
    ];
    const trend = buildProjectionTrend(snapshots, { inputs: poorInputs, annualReturnRate: 0 });
    expect(trend.hasTrend).toBe(true);
    expect(trend.points[1].full.projectedMonth).toBeNull();
    expect(trend.delta.full).toBeNull();
  });

  it("returns no delta when the previous month was already reached", () => {
    const snapshots = [
      { month: "2030-01", totalAssetsYen: 500000000, totalLiabilitiesYen: 0 },
      { month: "2030-02", totalAssetsYen: 510000000, totalLiabilitiesYen: 0 },
    ];
    const trend = buildProjectionTrend(snapshots, { inputs: baseInputs, annualReturnRate: 0 });
    expect(trend.points[0].full.alreadyReached).toBe(true);
    expect(trend.delta).toEqual({ side: null, full: null });
  });

  it("tolerates empty and invalid snapshots", () => {
    const trend = buildProjectionTrend(undefined, { inputs: baseInputs });
    expect(trend).toEqual({ hasTrend: false, points: [], delta: { side: null, full: null } });
    const invalid = buildProjectionTrend(
      [{ month: "bad", totalAssetsYen: 1 }, {}, { month: "2030-01" }],
      { inputs: baseInputs },
    );
    expect(invalid.points).toHaveLength(1);
    expect(invalid.points[0].fireTargetAssetsYen).toBe(0);
  });
});

describe("buildGoalChartData", () => {
  const snapshots = [
    { month: "2026-12", totalAssetsYen: 1000, totalLiabilitiesYen: 400 },
  ];
  const history = [
    { date: "2026-11-15", total: 100 },
    { date: "2026-11-30", total: 200 },
    { date: "2026-12-03", total: 300 },
    { date: "bad", total: 50 },
    { date: "2026-10-01", total: "x" },
  ];

  it("merges history and snapshots with snapshot priority", () => {
    const chart = buildGoalChartData({
      snapshots,
      history,
      assetGoals: null,
      fullRequiredAssetsYen: 90000000,
      sideRequiredAssetsYen: 70000000,
    });
    expect(chart.actualTotal).toEqual([
      { month: "2026-11", value: 200 },
      { month: "2026-12", value: 1000 },
    ]);
    expect(chart.actualNet).toEqual([{ month: "2026-12", value: 600 }]);
    expect(chart.projectedTotal).toEqual([]);
    expect(chart.goalYen).toBe(ASSET_GOAL_YEN);
    expect(chart.fullRequiredAssetsYen).toBe(90000000);
    expect(chart.sideRequiredAssetsYen).toBe(70000000);
  });

  it("tolerates null history points and snapshots without amounts", () => {
    const chart = buildGoalChartData({
      snapshots: [
        { month: "2027-01" },
        { month: "2027-02", totalAssetsYen: 100, totalLiabilitiesYen: 500 },
      ],
      history: [null, { date: "2026-12-15", total: 700 }],
      assetGoals: null,
    });
    expect(chart.actualTotal).toEqual([
      { month: "2026-12", value: 700 },
      { month: "2027-01", value: 0 },
      { month: "2027-02", value: 100 },
    ]);
    expect(chart.actualNet).toEqual([
      { month: "2027-01", value: 0 },
      { month: "2027-02", value: 0 },
    ]);
  });

  it("cuts the projection at the later goal plus 24 months", () => {
    const series = Array.from({ length: 100 }, (_, i) => ({
      monthOffset: i,
      monthKey: `2030-${String((i % 12) + 1).padStart(2, "0")}`,
      totalAssetsYen: i,
      netAssetsYen: i,
    }));
    const chart = buildGoalChartData({
      snapshots: [],
      history: null,
      assetGoals: {
        series,
        total: { reached: true, monthsToReach: 10 },
        net: { reached: true, monthsToReach: 20 },
      },
    });
    expect(chart.projectedTotal).toHaveLength(45); // 20 + 24 + 先頭の0
    expect(chart.fullRequiredAssetsYen).toBeNull();
  });

  it("uses the 30-year cutoff when a goal has no projection", () => {
    const series = Array.from({ length: 400 }, (_, i) => ({
      monthOffset: i,
      monthKey: "2030-01",
      totalAssetsYen: i,
      netAssetsYen: i,
    }));
    const chart = buildGoalChartData({
      snapshots: [],
      history: [],
      assetGoals: {
        series,
        total: { reached: true, monthsToReach: 10 },
        net: { reached: false, monthsToReach: null },
      },
    });
    expect(chart.projectedTotal).toHaveLength(361);
  });
});

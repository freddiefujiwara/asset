import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DUMMY_FAMILY_CONFIG } from "../../tests/helpers/dummyFamilyConfig";
import { resetFamilyConfig, setFamilyConfig } from "./familyConfig";
import {
  SIDE_FIRE_SCENARIO_INCOMES_YEN,
  addMonthsToKey,
  ageMonthsAt,
  buildSideFireInputs,
  buildSideFireScenario,
  buildSideFireScenarios,
  findEarliestGraduationMonthKey,
  monthKeyOf,
  monthsBetween,
  projectAssetsAtMonth,
  simulateSideFirePlan,
} from "./sideFire";

beforeEach(() => {
  setFamilyConfig(DUMMY_FAMILY_CONFIG);
});

afterEach(() => {
  resetFamilyConfig();
});

// 1980-01-01 生まれ。2030-01 でちょうど50歳。
const baseInputs = {
  startMonthKey: "2030-01",
  userBirthDate: "1980-01-01",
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

describe("month key helpers", () => {
  it("formats, adds and diffs month keys across year boundaries", () => {
    expect(monthKeyOf(2026, 3)).toBe("2026-03");
    expect(monthKeyOf(2026, 12)).toBe("2026-12");
    expect(addMonthsToKey("2026-11", 3)).toBe("2027-02");
    expect(addMonthsToKey("2026-01", -1)).toBe("2025-12");
    expect(monthsBetween("2026-01", "2027-01")).toBe(12);
    expect(monthsBetween("2027-01", "2026-01")).toBe(-12);
  });

  it("computes age in months at the end of a month", () => {
    expect(ageMonthsAt("1980-01-01", "2030-01")).toBe(600);
    expect(ageMonthsAt("1980-01-01", "2029-12")).toBe(599);
    // 月末日が誕生日より前の月は、まだ満年齢に達していない。
    expect(ageMonthsAt("1980-01-31", "2030-02")).toBe(600);
    expect(ageMonthsAt("1980-01-31", "2030-03")).toBe(602);
  });
});

describe("simulateSideFirePlan", () => {
  it("keeps assets flat while side income covers spending (before pension starts)", () => {
    const result = simulateSideFirePlan(baseInputs, {
      graduationMonthKey: "2030-01",
      sideAnnualIncomeYen: 6000000,
      annualReturnRate: 0,
      inflationRate: 0,
      spendingSafetyMarginRate: 0,
    });
    expect(result.assetsAtGraduationYen).toBe(50000000);
    expect(result.yearly[0]).toEqual({ monthKey: "2030-01", age: 50, assetsYen: 50000000 });
    // 50〜59歳はサイド収入＝支出で残高は横ばい。60歳から年金が上乗せされる。
    const beforeSixty = result.yearly.filter((point) => point.age < 60);
    expect(beforeSixty.every((point) => point.assetsYen === 50000000)).toBe(true);
    expect(result.yearly.find((point) => point.age === 65).assetsYen).toBeGreaterThan(50000000);
  });

  it("records the yearly flow breakdown when asked", () => {
    const inputs = {
      ...baseInputs,
      postFireExtraMonthlyYen: 60000,
      postFireFirstYearExtraYen: 1200000,
      retirementLumpSumYen: 0,
    };
    const options = {
      graduationMonthKey: "2030-01",
      sideAnnualIncomeYen: 6000000,
      annualReturnRate: 0,
      inflationRate: 0,
      spendingSafetyMarginRate: 0,
    };
    expect(simulateSideFirePlan(inputs, options).yearlyFlow).toBeNull();

    const result = simulateSideFirePlan(inputs, { ...options, recordYearlyFlow: true });
    const age50 = result.yearlyFlow.find((row) => row.age === 50);
    expect(age50.side).toBe(6000000);
    expect(age50.userSalary).toBe(0);
    expect(age50.pension).toBe(0);
    // 変動費＝（その他34万＋学費10万）×12、固定費＝（ローン6万＋FIRE後追加6万）×12、
    // 特別＝初年度追加120万（この年だけ）。
    expect(age50.living).toBe(5280000);
    expect(age50.fixed).toBe(1440000);
    expect(age50.special).toBe(1200000);
    expect(age50.tax).toBe(0);
    expect(age50.withdrawal).toBe(1920000);
    expect(age50.surplus).toBe(0);
    expect(age50.assetsYen).toBe(50000000 - 1920000);

    const age51 = result.yearlyFlow.find((row) => row.age === 51);
    expect(age51.special).toBe(0);
    expect(age51.withdrawal).toBe(720000);

    // どの年も「収入＋取り崩し ＝ 支出＋税金＋積立」で釣り合う。
    for (const row of result.yearlyFlow) {
      const inflow = row.userSalary + row.spouseSalary + row.side + row.pension + row.withdrawal;
      const outflow = row.fixed + row.living + row.special + row.tax + row.surplus;
      expect(Math.abs(inflow - outflow)).toBeLessThanOrEqual(6);
    }
  });

  it("records salary and surplus for the working years in the yearly flow", () => {
    const result = simulateSideFirePlan(
      { ...baseInputs, retirementLumpSumYen: 0 },
      {
        graduationMonthKey: "2031-01",
        sideAnnualIncomeYen: 0,
        annualReturnRate: 0,
        inflationRate: 0,
        spendingSafetyMarginRate: 0,
        recordYearlyFlow: true,
      },
    );
    const age50 = result.yearlyFlow.find((row) => row.age === 50);
    expect(age50.userSalary).toBe(12000000);
    expect(age50.spouseSalary).toBe(0);
    expect(age50.fixed).toBe(720000);
    expect(age50.living).toBe(5280000);
    expect(age50.surplus).toBe(6000000);
    expect(age50.withdrawal).toBe(0);
  });

  it("builds the yearly flow on the earliest viable graduation, not at fifty", () => {
    // 50歳卒業では持たないが、働き続ければ卒業できる規模。
    const inputs = {
      ...baseInputs,
      spendingAnnualYen: 7200000,
      retirementLumpSumYen: 0,
    };
    const scenario = buildSideFireScenario(inputs, {
      sideAnnualIncomeYen: 6000000,
      annualReturnRate: 0,
      inflationRate: 0,
      spendingSafetyMarginRate: 0,
      recordYearlyFlow: true,
    });
    expect(scenario.atFifty.survives).toBe(false);
    expect(scenario.earliestGraduation).not.toBeNull();
    expect(scenario.earliestGraduation.monthKey).not.toBe("2030-01");
    expect(scenario.flowGraduation.monthKey).toBe(scenario.earliestGraduation.monthKey);
    expect(scenario.flowGraduation.viable).toBe(true);
    // 50歳の年はまだ勤務中で給与があり、サイド収入は卒業の年から入る。
    const age50 = scenario.yearlyFlow.find((row) => row.age === 50);
    expect(age50.userSalary).toBe(12000000);
    expect(age50.side).toBe(0);
    const graduationRow = scenario.yearlyFlow.find(
      (row) => row.age === scenario.flowGraduation.ageYears,
    );
    expect(graduationRow.side).toBeGreaterThan(0);
    // 記録しない場合は null。
    const withoutFlow = buildSideFireScenario(inputs, {
      sideAnnualIncomeYen: 6000000,
      annualReturnRate: 0,
      inflationRate: 0,
      spendingSafetyMarginRate: 0,
    });
    expect(withoutFlow.yearlyFlow).toBeNull();
  });

  it("records the tax paid on withdrawals in the yearly flow", () => {
    const result = simulateSideFirePlan(
      {
        ...baseInputs,
        fireAssetsYen: 12000000,
        totalAssetsYen: 12000000,
        riskAssetsYen: 12000000,
        riskCostBasisYen: 6000000,
        taxRateOnGains: 0.20315,
        postFireExtraMonthlyYen: 0,
        postFireFirstYearExtraYen: 0,
        retirementLumpSumYen: 0,
      },
      {
        graduationMonthKey: "2030-01",
        sideAnnualIncomeYen: 0,
        annualReturnRate: 0,
        inflationRate: 0,
        spendingSafetyMarginRate: 0,
        recordYearlyFlow: true,
      },
    );
    const age50 = result.yearlyFlow.find((row) => row.age === 50);
    expect(age50.tax).toBeGreaterThan(0);
    // 取り崩しは支出600万＋税金で釣り合う。
    expect(Math.abs(age50.withdrawal - (6000000 + age50.tax))).toBeLessThanOrEqual(6);
  });

  it("reports the depletion month and age when spending drains the assets", () => {
    const result = simulateSideFirePlan(
      { ...baseInputs, fireAssetsYen: 6200000 },
      {
        graduationMonthKey: "2030-01",
        sideAnnualIncomeYen: 0,
        annualReturnRate: 0,
        inflationRate: 0,
        spendingSafetyMarginRate: 0,
      },
    );
    // 月50万円の支出（ローン・学費の軽減前）で13か月目に尽きる。
    expect(result.depletedMonthKey).toBe("2031-02");
    expect(result.depletedAge).toEqual({ ageYears: 51, ageExtraMonths: 1 });
  });

  it("counts pension income from age 60 using the reused pension logic", () => {
    const result = simulateSideFirePlan(
      {
        ...baseInputs,
        fireAssetsYen: 10000000,
        spendingAnnualYen: 600000,
        mortgageMonthlyYen: 0,
        educationMonthlyYen: 0,
        mortgagePayoffMonthKey: null,
        daughterIndependenceMonthKey: null,
      },
      { graduationMonthKey: "2030-01", sideAnnualIncomeYen: 0, annualReturnRate: 0 },
    );
    // 60歳まで月5万円の取り崩し（計600万円）、60歳からは年金が支出を上回る。
    expect(result.depletedMonthKey).toBeNull();
    expect(result.finalAssetsYen).toBeGreaterThan(4000000);
  });

  it("reduces spending after the mortgage payoff month", () => {
    const inputs = {
      ...baseInputs,
      startMonthKey: "2044-01",
      fireAssetsYen: 3000000,
      userSalaryAnnualYen: 0,
      spendingAnnualYen: 1320000,
    };
    const withPayoff = simulateSideFirePlan(inputs, {
      graduationMonthKey: "2044-01",
      sideAnnualIncomeYen: 0,
      annualReturnRate: 0,
    });
    const withoutPayoff = simulateSideFirePlan(
      { ...inputs, mortgagePayoffMonthKey: null },
      { graduationMonthKey: "2044-01", sideAnnualIncomeYen: 0, annualReturnRate: 0 },
    );
    // 完済（2044-06）後は月6万円の返済分だけ取り崩しが緩む。
    expect(withPayoff.finalAssetsYen).toBeGreaterThan(withoutPayoff.finalAssetsYen);
  });

  it("includes the spouse salary only until the spouse work end month", () => {
    const inputs = {
      ...baseInputs,
      startMonthKey: "2026-06",
      userBirthDate: "1980-01-01",
      userSalaryAnnualYen: 0,
      spendingAnnualYen: 0,
      mortgageMonthlyYen: 0,
      educationMonthlyYen: 0,
    };
    const withSpouse = simulateSideFirePlan(inputs, {
      graduationMonthKey: "2028-01",
      sideAnnualIncomeYen: 0,
      annualReturnRate: 0,
    });
    const withoutSpouse = simulateSideFirePlan(
      { ...inputs, spouseSalaryAnnualYen: 0 },
      { graduationMonthKey: "2028-01", sideAnnualIncomeYen: 0, annualReturnRate: 0 },
    );
    // 2026-06〜2027-12 の19か月 × 月10万円。
    expect(withSpouse.assetsAtGraduationYen - withoutSpouse.assetsAtGraduationYen).toBe(1900000);
  });

  it("returns null assets at graduation when graduation is beyond the horizon", () => {
    const result = simulateSideFirePlan(
      { ...baseInputs, startMonthKey: "2079-06" },
      { graduationMonthKey: "2081-01", sideAnnualIncomeYen: 0, annualReturnRate: 0 },
    );
    expect(result.assetsAtGraduationYen).toBeNull();
  });

  it("records monthly balances only when asked", () => {
    const plain = simulateSideFirePlan(baseInputs, {
      graduationMonthKey: "2030-01",
      sideAnnualIncomeYen: 6000000,
      annualReturnRate: 0,
      inflationRate: 0,
      spendingSafetyMarginRate: 0,
    });
    expect(plain.monthly).toBeNull();
    const recorded = simulateSideFirePlan(baseInputs, {
      graduationMonthKey: "2030-01",
      sideAnnualIncomeYen: 6000000,
      annualReturnRate: 0,
      inflationRate: 0,
      spendingSafetyMarginRate: 0,
      recordMonthly: true,
    });
    expect(recorded.monthly[0]).toEqual({ monthKey: "2030-01", assetsYen: 50000000 });
    expect(recorded.monthly[1].monthKey).toBe("2030-02");
    // 50歳から100歳の誕生月まで、開始月を含めて601点。
    expect(recorded.monthly).toHaveLength(601);
  });
});

describe("safety assumptions (inflation, margin, tax, post-FIRE extras, lump sum)", () => {
  const flatInputs = {
    ...baseInputs,
    fireAssetsYen: 100000000,
    totalAssetsYen: 100000000,
    mortgageMonthlyYen: 0,
    educationMonthlyYen: 0,
    mortgagePayoffMonthKey: null,
    daughterIndependenceMonthKey: null,
  };
  const noSafety = { inflationRate: 0, spendingSafetyMarginRate: 0 };

  it("drains assets faster with inflation and the spending safety margin", () => {
    const base = simulateSideFirePlan(flatInputs, {
      graduationMonthKey: "2030-01",
      sideAnnualIncomeYen: 0,
      annualReturnRate: 0,
      recordMonthly: true,
      ...noSafety,
    });
    const withSafety = simulateSideFirePlan(flatInputs, {
      graduationMonthKey: "2030-01",
      sideAnnualIncomeYen: 0,
      annualReturnRate: 0,
      recordMonthly: true,
    });
    // 10年後（年金開始前）の残高で比べる。
    expect(withSafety.monthly[120].assetsYen).toBeLessThan(base.monthly[120].assetsYen);
  });

  it("adds the post-FIRE extra expense and the first-year spike for 12 months", () => {
    const inputs = {
      ...flatInputs,
      fireAssetsYen: 10000000,
      totalAssetsYen: 10000000,
      spendingAnnualYen: 0,
      postFireExtraMonthlyYen: 60000,
      postFireFirstYearExtraYen: 1200000,
    };
    const result = simulateSideFirePlan(inputs, {
      graduationMonthKey: "2030-01",
      sideAnnualIncomeYen: 0,
      annualReturnRate: 0,
      recordMonthly: true,
      ...noSafety,
    });
    // 12か月で 追加支出 6万円×12 ＋ 初年度分 120万円 ＝ 192万円の取り崩し。
    expect(result.monthly[12].assetsYen).toBe(10000000 - 1920000);
    // 13か月目以降は初年度分が消え、追加支出だけが残る。
    expect(result.monthly[13].assetsYen).toBe(10000000 - 1920000 - 60000);
  });

  it("injects the retirement lump sum into cash at graduation", () => {
    const inputs = {
      ...flatInputs,
      fireAssetsYen: 10000000,
      totalAssetsYen: 10000000,
      spendingAnnualYen: 0,
      retirementLumpSumYen: 5000000,
    };
    const result = simulateSideFirePlan(inputs, {
      graduationMonthKey: "2030-01",
      sideAnnualIncomeYen: 0,
      annualReturnRate: 0,
      recordMonthly: true,
      ...noSafety,
    });
    // 卒業時点の資産は退職金を含まず、その翌月から残高に乗る。
    expect(result.assetsAtGraduationYen).toBe(10000000);
    expect(result.monthly[1].assetsYen).toBe(15000000);
  });

  it("taxes only the gain portion when withdrawing from risk assets", () => {
    const inputs = {
      ...flatInputs,
      fireAssetsYen: 1200000,
      totalAssetsYen: 1200000,
      riskAssetsYen: 1200000,
      riskCostBasisYen: 0, // 全額が含み益
      spendingAnnualYen: 1200000,
    };
    const withTax = simulateSideFirePlan(inputs, {
      graduationMonthKey: "2030-01",
      sideAnnualIncomeYen: 0,
      annualReturnRate: 0,
      ...noSafety,
    });
    const withoutTax = simulateSideFirePlan(
      { ...inputs, taxRateOnGains: 0 },
      {
        graduationMonthKey: "2030-01",
        sideAnnualIncomeYen: 0,
        annualReturnRate: 0,
        ...noSafety,
      },
    );
    // 税金なしなら12か月持つが、含み益への課税で手取りが目減りし早く尽きる。
    expect(withTax.depletedMonthKey).toBe("2030-11");
    expect(withoutTax.depletedMonthKey).toBe("2031-02");
    // 取得原価が不明な場合は、全額が原価（課税対象の含み益なし）として扱う。
    const unknownBasis = simulateSideFirePlan(
      { ...inputs, riskCostBasisYen: undefined },
      {
        graduationMonthKey: "2030-01",
        sideAnnualIncomeYen: 0,
        annualReturnRate: 0,
        ...noSafety,
      },
    );
    expect(unknownBasis.depletedMonthKey).toBe("2031-02");
  });

  it("honours a starting risk-assets override and a zero total-assets base", () => {
    const inputs = {
      ...flatInputs,
      fireAssetsYen: 10000000,
      totalAssetsYen: 0,
      riskAssetsYen: 8000000,
      riskCostBasisYen: 8000000,
      spendingAnnualYen: 0,
    };
    const result = simulateSideFirePlan(inputs, {
      graduationMonthKey: "2030-01",
      sideAnnualIncomeYen: 0,
      annualReturnRate: 0.12,
      startRiskAssetsYen: 5000000,
      recordMonthly: true,
      ...noSafety,
    });
    // 開始リスク資産の指定（500万円）だけが増え、残りの現金500万円は不変。
    expect(result.monthly[12].assetsYen).toBe(10600000);
    // 指定が開始資産を超える場合は開始資産で頭打ち、負の場合は0になる。
    const capped = simulateSideFirePlan(inputs, {
      graduationMonthKey: "2030-01",
      sideAnnualIncomeYen: 0,
      annualReturnRate: 0.12,
      startRiskAssetsYen: 999999999,
      recordMonthly: true,
      ...noSafety,
    });
    expect(capped.monthly[12].assetsYen).toBe(11200000);
    const floored = simulateSideFirePlan(inputs, {
      graduationMonthKey: "2030-01",
      sideAnnualIncomeYen: 0,
      annualReturnRate: 0.12,
      startRiskAssetsYen: -1,
      recordMonthly: true,
      ...noSafety,
    });
    expect(floored.monthly[12].assetsYen).toBe(10000000);
  });

  it("depletes immediately when the tax factor reaches 100%", () => {
    const inputs = {
      ...flatInputs,
      fireAssetsYen: 1200000,
      totalAssetsYen: 1200000,
      riskAssetsYen: 1200000,
      riskCostBasisYen: 0,
      taxRateOnGains: 1,
      spendingAnnualYen: 1200000,
    };
    const result = simulateSideFirePlan(inputs, {
      graduationMonthKey: "2030-01",
      sideAnnualIncomeYen: 0,
      annualReturnRate: 0,
      ...noSafety,
    });
    // 含み益への課税が100%なら、リスク資産から手取りを取り出せない。
    expect(result.depletedMonthKey).toBe("2030-02");
  });

  it("reduces living costs by a third of the target categories after independence", () => {
    const inputs = {
      ...flatInputs,
      fireAssetsYen: 10000000,
      totalAssetsYen: 10000000,
      spendingAnnualYen: 360000,
      independenceLivingReductionMonthlyYen: 10000,
      daughterIndependenceMonthKey: "2030-06",
    };
    const result = simulateSideFirePlan(inputs, {
      graduationMonthKey: "2030-01",
      sideAnnualIncomeYen: 0,
      annualReturnRate: 0,
      recordMonthly: true,
      ...noSafety,
    });
    // 独立月（2030-06）までは月3万円、翌月からは月2万円の取り崩し。
    expect(result.monthly[6].assetsYen).toBe(10000000 - 30000 * 6);
    expect(result.monthly[7].assetsYen).toBe(10000000 - 30000 * 6 - 20000);
  });

  it("applies returns only to the risk-asset portion", () => {
    const inputs = {
      ...flatInputs,
      fireAssetsYen: 10000000,
      totalAssetsYen: 10000000,
      riskAssetsYen: 5000000,
      riskCostBasisYen: 5000000,
      spendingAnnualYen: 0,
    };
    const result = simulateSideFirePlan(inputs, {
      graduationMonthKey: "2030-01",
      sideAnnualIncomeYen: 0,
      annualReturnRate: 0.12,
      recordMonthly: true,
      ...noSafety,
    });
    // 現金500万円は増えず、リスク資産500万円だけが12%増える。
    expect(result.monthly[12].assetsYen).toBe(10600000);
  });
});

describe("graduation search helpers", () => {
  it("projects assets at a future month from the work phase alone", () => {
    // 月+50万円（給与100万円−支出50万円、妻の給与は2027年で終了済み）×12か月。
    expect(
      projectAssetsAtMonth(baseInputs, {
        monthKey: "2031-01",
        annualReturnRate: 0,
        inflationRate: 0,
        spendingSafetyMarginRate: 0,
      }),
    ).toBe(56000000);
  });

  it("accepts a starting-assets override for the earliest graduation search", () => {
    const noSafety = { inflationRate: 0, spendingSafetyMarginRate: 0 };
    const withDefault = findEarliestGraduationMonthKey(baseInputs, 0, 0, 50000000, noSafety);
    const withSmaller = findEarliestGraduationMonthKey(baseInputs, 0, 0, 10000000, noSafety);
    expect(withDefault).not.toBeNull();
    // 開始資産が少ないほど卒業は遅くなる（または不可能になる）。
    expect(withSmaller === null || withSmaller > withDefault).toBe(true);
  });
});

describe("buildSideFireScenario", () => {
  it("finds immediate graduation when assets are ample", () => {
    const scenario = buildSideFireScenario(baseInputs, {
      sideAnnualIncomeYen: 4000000,
      annualReturnRate: 0.04,
      inflationRate: 0,
      spendingSafetyMarginRate: 0,
    });
    expect(scenario.earliestGraduation).toEqual({
      monthKey: "2030-01",
      ageYears: 50,
      ageExtraMonths: 0,
    });
    expect(scenario.atFifty.survives).toBe(true);
    expect(scenario.atFifty.depletionAge).toBeNull();
    expect(scenario.atFifty.coverageRate).toBeGreaterThan(1);
    expect(scenario.trajectory.length).toBeGreaterThan(40);
  });

  it("reports infeasibility when even graduation at 65 cannot sustain", () => {
    const scenario = buildSideFireScenario(
      { ...baseInputs, fireAssetsYen: 0, userSalaryAnnualYen: 3000000 },
      { sideAnnualIncomeYen: 0, annualReturnRate: 0 },
    );
    expect(scenario.earliestGraduation).toBeNull();
    expect(scenario.atFifty.survives).toBe(false);
    expect(scenario.atFifty.depletionAge).not.toBeNull();
    // 物価上昇込みでは、探索上限の2億円でも持たない。
    expect(scenario.atFifty.requiredAssetsYen).toBeNull();
    expect(scenario.atFifty.coverageRate).toBeNull();
  });

  it("returns null required assets when no realistic amount sustains the plan", () => {
    const scenario = buildSideFireScenario(
      { ...baseInputs, spendingAnnualYen: 120000000, mortgageMonthlyYen: 0, educationMonthlyYen: 0 },
      { sideAnnualIncomeYen: 0, annualReturnRate: 0 },
    );
    expect(scenario.atFifty.requiredAssetsYen).toBeNull();
    expect(scenario.atFifty.coverageRate).toBeNull();
  });

  // 5シナリオ分の探索は重いため、このテストだけ制限時間を延ばす。
  it("builds the five fixed scenarios", { timeout: 30000 }, () => {
    const scenarios = buildSideFireScenarios(baseInputs, { annualReturnRate: 0.04 });
    expect(scenarios.map((s) => s.annualIncomeYen)).toEqual(SIDE_FIRE_SCENARIO_INCOMES_YEN);
    // サイド収入が多いほど必要資産は下がる。
    expect(scenarios[4].atFifty.requiredAssetsYen).toBeLessThan(
      scenarios[0].atFifty.requiredAssetsYen,
    );
  });
});

describe("buildSideFireInputs", () => {
  const incomeRows = [
    { year: 2022, net: 9000000, cashOut: 9000000, cashOutMonths: 12 },
    { year: 2023, net: 10000000, cashOut: 6000000, cashOutMonths: 12 },
    { year: 2024, net: 10500000, cashOut: 5000000, cashOutMonths: 12 },
    { year: 2025, net: 11000000, cashOut: 7000000, cashOutMonths: 12 },
  ];

  const salaryEntry = (date, amount, overrides = {}) => ({
    date,
    amount,
    name: "給与 イオンリテ-ル(カ",
    category: "収入/給与",
    isTransfer: false,
    ...overrides,
  });

  it("derives every assumption from the actual data", () => {
    const cashFlow = [];
    for (let month = 1; month <= 11; month += 1) {
      const key = `2026-${String(month).padStart(2, "0")}-05`;
      cashFlow.push(salaryEntry(key, 140000));
      cashFlow.push({ date: key, amount: -61000, name: "住宅ローン", category: "住宅/ローン返済", isTransfer: false });
      cashFlow.push({ date: key, amount: -100000, name: "学費", category: "教養・教育/学費", isTransfer: false });
      cashFlow.push({ date: key, amount: -30000, name: "食料品", category: "食費/食料品", isTransfer: false });
    }
    cashFlow.push(salaryEntry("2025-12-05", 140000));
    cashFlow.push({ date: "2025-12-05", amount: -61000, name: "住宅ローン", category: "住宅/ローン返済", isTransfer: false });
    cashFlow.push({ date: "2025-12-05", amount: -100000, name: "学費", category: "教養・教育/学費", isTransfer: false });
    cashFlow.push({ date: "2025-12-05", amount: -30000, name: "食料品", category: "食費/食料品", isTransfer: false });
    cashFlow.push(salaryEntry("2026-08-10", 100000, { name: "賞与 イオンリテ-ル(カ", category: "収入/一時所得" }));
    // 対象外: 振替、期間外、雇用主の異なる収入、書籍（学費でない教育費）。
    cashFlow.push(salaryEntry("2026-05-05", 999999, { isTransfer: true }));
    cashFlow.push(salaryEntry("2025-11-05", 140000));
    cashFlow.push({ date: "2026-05-05", amount: 500, name: "イオン川口 (割引き)", category: "収入/一時所得", isTransfer: false });
    cashFlow.push({ date: "2026-05-05", amount: -3000, name: "書籍", category: "教養・教育/書籍", isTransfer: false });

    const inputs = buildSideFireInputs({
      portfolio: {
        totals: { assetsYen: 20000000 },
        holdings: {
          stocks: [{ 評価額: "1000000", 評価損益: "250000" }],
          funds: [],
          pensions: [],
          crypto: [],
        },
      },
      incomeRows,
      cashFlow,
      now: new Date(2026, 11, 4),
    });

    expect(inputs.startMonthKey).toBe("2026-12");
    expect(inputs.totalAssetsYen).toBe(20000000);
    expect(inputs.fireAssetsYen).toBe(11000000); // 総資産 − 大学資金（ダミー設定 900万円）
    expect(inputs.userSalaryAnnualYen).toBe(11000000);
    expect(inputs.userSalaryYear).toBe(2025);
    expect(inputs.spendingAnnualYen).toBe(6000000); // 2023〜2025年の平均
    expect(inputs.spendingBasis.map((b) => b.year)).toEqual([2023, 2024, 2025]);
    expect(inputs.spouseSalaryWindow).toEqual({ startMonthKey: "2025-12", endMonthKey: "2026-11" });
    expect(inputs.spouseSalaryAnnualYen).toBe(140000 * 12 + 100000);
    expect(inputs.mortgageMonthlyYen).toBe(61000);
    expect(inputs.educationMonthlyYen).toBe(100000);
    // 食費 月3万円 → 独立後の逓減分はその1/3。
    expect(inputs.independenceLivingReductionMonthlyYen).toBe(10000);
    expect(inputs.mortgagePayoffMonthKey).toBe("2044-06");
    expect(inputs.daughterIndependenceMonthKey).toBe("2039-04");
    expect(inputs.spouseWorkEndMonthKey).toBe("2027-12");
    expect(inputs.userBirthDate).toBe("1980-01-01");
    // リスク資産と取得原価（含み益25万円）、安全策の前提も実績から組み立てる。
    expect(inputs.riskAssetsYen).toBe(1000000);
    expect(inputs.riskCostBasisYen).toBe(750000);
    expect(inputs.taxRateOnGains).toBe(0.20315);
    expect(inputs.postFireExtraMonthlyYen).toBe(60000);
    // 世帯年収（1100万円＋178万円）の15%を1万円単位に丸める。
    expect(inputs.postFireFirstYearExtraYen).toBe(1920000);
    expect(inputs.retirementLumpSumYen).toBe(5000000);
    expect(inputs.monthlyInvestmentSelfYen).toBe(310000);
    expect(inputs.monthlyInvestmentSpouseYen).toBe(90000);
  });

  it("uses the previous 12 months when entries already exist for the current month", () => {
    const inputs = buildSideFireInputs({
      portfolio: { totals: { assetsYen: 0 } },
      incomeRows: [],
      cashFlow: [salaryEntry("2026-12-01", 140000), salaryEntry("2026-11-05", 140000)],
      now: new Date(2026, 11, 4),
    });
    expect(inputs.spouseSalaryWindow).toEqual({ startMonthKey: "2025-12", endMonthKey: "2026-11" });
    expect(inputs.spouseSalaryAnnualYen).toBe(140000);
  });

  it("skips rows without a full year of cash-out and entries with invalid amounts", () => {
    const inputs = buildSideFireInputs({
      portfolio: { totals: { assetsYen: 20000000 } },
      incomeRows: [
        { year: 2025, net: 11000000, cashOut: null, cashOutMonths: 0 },
        { year: 2026, cashOut: 5000000, cashOutMonths: 6 },
      ],
      cashFlow: [
        salaryEntry("2026-11-05", 140000),
        salaryEntry("2026-11-06", "x"),
        { date: "2026-11-07", amount: -5000 },
        null,
      ],
      now: new Date(2026, 11, 4),
    });
    // 最新行に net が無い場合は 0、支出は通年の年だけが対象。
    expect(inputs.userSalaryAnnualYen).toBe(0);
    expect(inputs.userSalaryYear).toBe(2026);
    expect(inputs.spendingAnnualYen).toBe(0);
    expect(inputs.spouseSalaryAnnualYen).toBe(140000);
  });

  it("tolerates missing data", () => {
    const noTotals = buildSideFireInputs({
      portfolio: { totals: {} },
      incomeRows: null,
      cashFlow: null,
      now: new Date(2026, 11, 4),
    });
    expect(noTotals.fireAssetsYen).toBe(0);
    expect(noTotals.spouseSalaryWindow.startMonthKey).toBeNull();

    const inputs = buildSideFireInputs({
      portfolio: null,
      incomeRows: [],
      cashFlow: [{ date: "not-a-date", amount: "x", name: "", category: "" }],
      now: new Date(2026, 11, 4),
    });
    expect(inputs.fireAssetsYen).toBe(0);
    expect(inputs.userSalaryAnnualYen).toBe(0);
    expect(inputs.userSalaryYear).toBeNull();
    expect(inputs.spendingAnnualYen).toBe(0);
    expect(inputs.spendingBasis).toEqual([]);
    expect(inputs.spouseSalaryAnnualYen).toBe(0);
    expect(inputs.spouseSalaryWindow.startMonthKey).toBeNull();
  });
});

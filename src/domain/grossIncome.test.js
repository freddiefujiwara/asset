import { describe, expect, it } from "vitest";
import { computeNetFromGrossYen, estimateGrossFromNetYen } from "./grossIncome";

describe("computeNetFromGrossYen", () => {
  it("returns 0 for non-positive input", () => {
    expect(computeNetFromGrossYen(0)).toBe(0);
    expect(computeNetFromGrossYen(-100)).toBe(0);
    expect(computeNetFromGrossYen(Number.NaN)).toBe(0);
  });

  it("deducts roughly 22% from a gross of 5,200,000 yen", () => {
    const net = computeNetFromGrossYen(5200000);
    expect(net).toBeGreaterThan(3900000);
    expect(net).toBeLessThan(4100000);
  });

  it("covers every salary deduction and tax bracket with larger grosses", () => {
    // 給与所得控除と所得税の全 bracket を通る額面の列。
    // 値は単調増加と大まかな控除率だけを見る。
    const grosses = [1700000, 7000000, 9000000, 12000000, 20000000, 30000000, 55000000];
    const nets = grosses.map((g) => computeNetFromGrossYen(g));
    for (let i = 1; i < nets.length; i++) {
      expect(nets[i]).toBeGreaterThan(nets[i - 1]);
    }
    for (let i = 0; i < grosses.length; i++) {
      expect(nets[i]).toBeGreaterThan(grosses[i] * 0.4);
      expect(nets[i]).toBeLessThan(grosses[i]);
    }
  });

  it("has no resident tax when the taxable income is zero", () => {
    // 額面100万円では所得税・住民税の課税所得がともに0になる。
    const net = computeNetFromGrossYen(1000000);
    expect(net).toBeCloseTo(1000000 * (1 - 0.1545), 0);
  });
});

describe("estimateGrossFromNetYen", () => {
  it("returns 0 for non-positive input", () => {
    expect(estimateGrossFromNetYen(0)).toBe(0);
    expect(estimateGrossFromNetYen(-100)).toBe(0);
    expect(estimateGrossFromNetYen(Number.NaN)).toBe(0);
  });

  it("estimates known ballparks (gross needed for the net)", () => {
    expect(estimateGrossFromNetYen(4000000)).toBeGreaterThanOrEqual(5100000);
    expect(estimateGrossFromNetYen(4000000)).toBeLessThanOrEqual(5300000);
    expect(estimateGrossFromNetYen(3000000)).toBeGreaterThanOrEqual(3750000);
    expect(estimateGrossFromNetYen(3000000)).toBeLessThanOrEqual(3950000);
    expect(estimateGrossFromNetYen(2000000)).toBeGreaterThanOrEqual(2400000);
    expect(estimateGrossFromNetYen(2000000)).toBeLessThanOrEqual(2650000);
    expect(estimateGrossFromNetYen(1000000)).toBeGreaterThanOrEqual(1100000);
    expect(estimateGrossFromNetYen(1000000)).toBeLessThanOrEqual(1300000);
  });

  it("round-trips through the net model within rounding", () => {
    for (const net of [1000000, 2000000, 3000000, 4000000]) {
      const gross = estimateGrossFromNetYen(net);
      expect(Math.abs(computeNetFromGrossYen(gross) - net)).toBeLessThan(20000);
    }
  });

  it("is monotonic in the net income", () => {
    expect(estimateGrossFromNetYen(2000000)).toBeGreaterThan(
      estimateGrossFromNetYen(1000000),
    );
    expect(estimateGrossFromNetYen(4000000)).toBeGreaterThan(
      estimateGrossFromNetYen(3000000),
    );
  });
});

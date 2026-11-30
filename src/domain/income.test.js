import { describe, expect, it } from "vitest";
import { normalizeIncomeRows } from "./income";

describe("normalizeIncomeRows", () => {
  it("returns [] for payloads without an income array", () => {
    expect(normalizeIncomeRows(null)).toEqual([]);
    expect(normalizeIncomeRows(undefined)).toEqual([]);
    expect(normalizeIncomeRows({})).toEqual([]);
    expect(normalizeIncomeRows({ income: "nope" })).toEqual([]);
  });

  it("accepts a bare array payload", () => {
    expect(normalizeIncomeRows([{ year: 2020, payment: 100 }])).toEqual([
      {
        year: 2020,
        yearLabel: "",
        payment: 100,
        afterDeduction: 0,
        deductionsTotal: 0,
        withholdingTax: 0,
        socialInsurance: 0,
        lifeInsuranceDeduction: 0,
        housingLoanDeduction: 0,
        residentTax: 0,
        net: 100,
        cashOut: null,
        cashOutMonths: 0,
        netMinusCashOut: null,
        payer: "",
        note: "",
      },
    ]);
  });

  it("maps snake_case fields, coerces amounts and sorts by year", () => {
    const rows = normalizeIncomeRows({
      income: [
        {
          year: "2025",
          year_label: "令和7年",
          payment: "17720836",
          after_deduction: 15770836,
          deductions_total: 1981448,
          withholding_tax: 3077600,
          social_insurance: 1981448,
          life_insurance_deduction: 0,
          housing_loan_deduction: 0,
          resident_tax: 993803,
          payer: "楽天グループ株式会社",
          note: "メモ",
        },
        { year: 2013, payment: 7722998 },
      ],
    });
    expect(rows.map((row) => row.year)).toEqual([2013, 2025]);
    expect(rows[1]).toEqual({
      year: 2025,
      yearLabel: "令和7年",
      payment: 17720836,
      afterDeduction: 15770836,
      deductionsTotal: 1981448,
      withholdingTax: 3077600,
      socialInsurance: 1981448,
      lifeInsuranceDeduction: 0,
      housingLoanDeduction: 0,
      residentTax: 993803,
      net: 11667985,
      cashOut: null,
      cashOutMonths: 0,
      netMinusCashOut: null,
      payer: "楽天グループ株式会社",
      note: "メモ",
    });
  });

  it("joins yearly cash-out totals onto the slip rows by year", () => {
    const rows = normalizeIncomeRows({
      income: [
        { year: 2024, payment: 100 },
        { year: 2025, payment: 200 },
      ],
      cash_out: [
        { year: 2025, amount: 4567890, months: 12 },
        { year: 2026, amount: 1000, months: 11 },
        { year: "bad", amount: 5, months: 1 },
      ],
    });
    expect(rows[0].cashOut).toBeNull();
    expect(rows[0].cashOutMonths).toBe(0);
    expect(rows[1].cashOut).toBe(4567890);
    expect(rows[1].cashOutMonths).toBe(12);
    expect(rows[0].netMinusCashOut).toBeNull();
    expect(rows[1].netMinusCashOut).toBe(200 - 4567890);
  });

  it("derives net as payment minus social insurance, withholding tax and resident tax", () => {
    const [row] = normalizeIncomeRows({
      income: [{ year: 2020, payment: 6582285, social_insurance: 817839, withholding_tax: 8200, resident_tax: 300000 }],
    });
    expect(row.residentTax).toBe(300000);
    expect(row.net).toBe(5456246);
  });

  it("drops rows before 2013, whose cash-out data is missing or partial", () => {
    const rows = normalizeIncomeRows({
      income: [{ year: 2010 }, { year: 2011 }, { year: 2012 }, { year: 2013 }],
    });
    expect(rows.map((row) => row.year)).toEqual([2013]);
  });

  it("drops rows without a valid year and tolerates null rows", () => {
    const rows = normalizeIncomeRows({
      income: [null, { year: 0 }, { year: -1 }, { year: 2020.5 }, { year: "abc" }, { year: 2021 }],
    });
    expect(rows.map((row) => row.year)).toEqual([2021]);
  });

  it("turns non-numeric amounts into 0", () => {
    const [row] = normalizeIncomeRows({
      income: [{ year: 2022, payment: "abc", withholding_tax: null }],
    });
    expect(row.payment).toBe(0);
    expect(row.withholdingTax).toBe(0);
  });
});

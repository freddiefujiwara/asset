// Yearly withholding-slip figures, served by the backend via
// action=income (the master is the "income" spreadsheet in the
// data folder: one row per year, snake_case columns). Rows are
// normalized here so views can rely on numeric amounts and
// ascending years.

const toAmount = (value) => {
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : 0;
};

export function normalizeIncomeRows(payload) {
  const rows = Array.isArray(payload) ? payload : payload?.income;
  if (!Array.isArray(rows)) {
    return [];
  }
  return rows
    .map((row) => {
      const year = Number(row?.year);
      if (!Number.isInteger(year) || year <= 0) {
        return null;
      }
      return {
        year,
        yearLabel: String(row?.year_label ?? ""),
        payment: toAmount(row?.payment),
        afterDeduction: toAmount(row?.after_deduction),
        deductionsTotal: toAmount(row?.deductions_total),
        withholdingTax: toAmount(row?.withholding_tax),
        socialInsurance: toAmount(row?.social_insurance),
        lifeInsuranceDeduction: toAmount(row?.life_insurance_deduction),
        housingLoanDeduction: toAmount(row?.housing_loan_deduction),
        payer: String(row?.payer ?? ""),
        note: String(row?.note ?? ""),
      };
    })
    .filter((row) => row !== null)
    .sort((a, b) => a.year - b.year);
}

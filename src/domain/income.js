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
  // Yearly cash-out totals (Money Forward entries, aggregated by
  // the backend) ride in the same payload and are joined onto the
  // slip rows by year. Years without entries keep cashOut null.
  const cashOutByYear = new Map();
  const cashOutRows = Array.isArray(payload) ? null : payload?.cash_out;
  if (Array.isArray(cashOutRows)) {
    cashOutRows.forEach((entry) => {
      const year = Number(entry?.year);
      if (Number.isInteger(year) && year > 0) {
        cashOutByYear.set(year, {
          amount: toAmount(entry?.amount),
          months: toAmount(entry?.months),
        });
      }
    });
  }
  return rows
    .map((row) => {
      const year = Number(row?.year);
      if (!Number.isInteger(year) || year <= 0) {
        return null;
      }
      const payment = toAmount(row?.payment);
      const withholdingTax = toAmount(row?.withholding_tax);
      const socialInsurance = toAmount(row?.social_insurance);
      const cashOut = cashOutByYear.get(year);
      return {
        year,
        yearLabel: String(row?.year_label ?? ""),
        payment,
        afterDeduction: toAmount(row?.after_deduction),
        deductionsTotal: toAmount(row?.deductions_total),
        withholdingTax,
        socialInsurance,
        lifeInsuranceDeduction: toAmount(row?.life_insurance_deduction),
        housingLoanDeduction: toAmount(row?.housing_loan_deduction),
        // 手取り: 源泉徴収票ベースの近似（支払金額 − 社会保険料等
        // − 源泉徴収税額）。住民税は票に含まれないため差し引かない。
        net: payment - socialInsurance - withholdingTax,
        cashOut: cashOut ? cashOut.amount : null,
        cashOutMonths: cashOut ? cashOut.months : 0,
        // 手取り−支出（その年に回せた額の目安）。支出の集計がある年のみ。
        netMinusCashOut: cashOut ? payment - socialInsurance - withholdingTax - cashOut.amount : null,
        payer: String(row?.payer ?? ""),
        note: String(row?.note ?? ""),
      };
    })
    .filter((row) => row !== null)
    .sort((a, b) => a.year - b.year);
}

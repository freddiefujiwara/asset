// 手取り年収と額面（総支給）の換算。給与所得者で社会保険に加入する
// 前提の簡易モデルで、扶養控除・配偶者控除・個別の控除は含まない。
// あくまで目安のための換算であり、正確な税額計算ではない。

// 社会保険料の本人負担率の目安（協会けんぽ東京・40歳以上で介護保険あり）。
// 健康保険（介護保険込み）約5.75%＋厚生年金9.15%＋雇用保険0.55%。
const SOCIAL_INSURANCE_RATE = 0.1545;

// 給与所得控除（現行の速算表）。
function salaryIncomeDeductionYen(grossYen) {
  if (grossYen <= 1625000) return 550000;
  if (grossYen <= 1800000) return grossYen * 0.4 - 100000;
  if (grossYen <= 3600000) return grossYen * 0.3 + 80000;
  if (grossYen <= 6600000) return grossYen * 0.2 + 440000;
  if (grossYen <= 8500000) return grossYen * 0.1 + 1100000;
  return 1950000;
}

// 所得税（速算表＋復興特別所得税2.1%）。
function incomeTaxYen(taxableYen) {
  if (taxableYen <= 0) return 0;
  const brackets = [
    [1950000, 0.05, 0],
    [3300000, 0.1, 97500],
    [6950000, 0.2, 427500],
    [9000000, 0.23, 636000],
    [18000000, 0.33, 1536000],
    [40000000, 0.4, 2796000],
    [Number.POSITIVE_INFINITY, 0.45, 4796000],
  ];
  const [, rate, deduction] = brackets.find(([limit]) => taxableYen <= limit);
  return (taxableYen * rate - deduction) * 1.021;
}

/**
 * 額面（総支給）から手取りを計算する簡易モデル。
 */
export function computeNetFromGrossYen(grossYen) {
  if (!Number.isFinite(grossYen) || grossYen <= 0) return 0;
  const socialInsuranceYen = grossYen * SOCIAL_INSURANCE_RATE;
  const deductionYen = salaryIncomeDeductionYen(grossYen);
  const incomeTaxableYen = Math.max(
    0,
    grossYen - deductionYen - socialInsuranceYen - 480000,
  );
  const residentTaxableYen = Math.max(
    0,
    grossYen - deductionYen - socialInsuranceYen - 430000,
  );
  const residentTaxYen =
    residentTaxableYen > 0 ? residentTaxableYen * 0.1 + 5000 : 0;
  return (
    grossYen - socialInsuranceYen - incomeTaxYen(incomeTaxableYen) - residentTaxYen
  );
}

/**
 * 手取り年収から額面（総支給）の目安を逆算する。
 * 結果は万円単位に丸める。
 */
export function estimateGrossFromNetYen(netYen) {
  if (!Number.isFinite(netYen) || netYen <= 0) return 0;
  let low = netYen;
  let high = netYen * 2;
  for (let i = 0; i < 60; i++) {
    const mid = (low + high) / 2;
    if (computeNetFromGrossYen(mid) < netYen) {
      low = mid;
    } else {
      high = mid;
    }
  }
  return Math.round(((low + high) / 2) / 10000) * 10000;
}

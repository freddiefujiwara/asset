// FIRE表示用の日付・期間フォーマッタ（旧 features/fireSimulator/formatters から移設）。
export function fireDate(months, baseDate = new Date()) {
  if (months >= 1200 || months < 0) return "未達成 (100年以上)";
  const date = new Date(baseDate);
  date.setMonth(date.getMonth() + months);
  return `${date.getFullYear()}年${date.getMonth() + 1}月`;
}

export function formatMonths(months) {
  if (months >= 1200 || months < 0) return "100年以上";
  const years = Math.floor(months / 12);
  const remainingMonths = months % 12;
  if (years === 0) return `${remainingMonths}ヶ月`;
  return `${years}年${remainingMonths}ヶ月`;
}

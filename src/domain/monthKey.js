// "YYYY-MM" 形式の月キーの変換ヘルパー。
export function formatMonthKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function shiftMonthKey(monthKey, delta) {
  const [year, month] = String(monthKey).split("-").map(Number);
  const shifted = new Date(year, month - 1 + delta, 1);
  return formatMonthKey(shifted);
}

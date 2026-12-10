import { CASH_FLOW_CONFIG, CATEGORY_DELIMITER, UNCATEGORIZED } from "./constants";

const categoryOf = (categoryOrItem) => {
  const isObj = Boolean(categoryOrItem) && typeof categoryOrItem === "object";
  return String((isObj ? categoryOrItem.category : categoryOrItem) ?? "");
};

/**
 * 支出に数えない明細かどうか。「支出」の定義（年次キャッシュアウト）の
 * 中核で、除外ルールはここにだけ置く。振替、投資、決済の裏側
 * （カード引き落とし・ATM引き出し等）、仕送りなどの資金移動が対象。
 * 特別な支出は実支出なので含めない（分類側で生活費からだけ外す）。
 */
const isExcludedFromSpending = (categoryOrItem) => {
  const isObj = Boolean(categoryOrItem) && typeof categoryOrItem === "object";
  if (isObj && categoryOrItem.isTransfer) return true;
  // 暗号資産の現物買付（楽天ウォレットの「現物取引」表記）は投資であり支出ではない
  if (isObj && String(categoryOrItem.name ?? "").includes("現物取引")) return true;
  const category = categoryOf(categoryOrItem);
  if (category.startsWith("現金")) return true;
  if (category.startsWith("カード")) return true;
  return CASH_FLOW_CONFIG.EXCLUDE.some((k) => category.includes(k));
};

/**
 * 「支出」の唯一の定義（月次・年次・明細で共通、年次キャッシュアウトが正）。
 * 出金かつ、支出に数えない明細でないもの。生活費はこの部分集合（固定費＋変動費）。
 */
export function isCashOutEntry(item) {
  if (!item || item.isTransfer || Number(item.amount) >= 0) return false;
  if (isSpecialExpense(item)) return true;
  return !isExcludedFromSpending(item);
}

/**
 * 特別支出かどうか（カテゴリが「特別な支出」で始まる出金）。
 * getExpenseType では "exclude" 扱いとなり生活費には含めないが、
 * 収支画面の要確認リストと月次グラフでは通常の除外と分けて扱うため、
 * 判定をここに一本化する。
 */
export function isSpecialExpense(item) {
  if (!item || item.isTransfer || Number(item.amount) >= 0) return false;
  return String(item.category ?? "").startsWith("特別な支出");
}

/**
 * カテゴリ文字列または明細オブジェクトから分類を返す (fixed | variable | exclude)
 * 「支出」の定義（isCashOutEntry）の上に乗り、生活費としての内訳と
 * 特別な支出の切り分けだけを足す。
 * @param {string|object} categoryOrItem
 */
export const getExpenseType = (categoryOrItem) => {
  if (isExcludedFromSpending(categoryOrItem)) return "exclude";
  const category = categoryOf(categoryOrItem);
  if (category.startsWith("特別な支出")) return "exclude";
  if (CASH_FLOW_CONFIG.FIXED.some((k) => category.includes(k))) return "fixed";
  return "variable"; // それ以外はすべて変動費
};

export function getCategoryLabel(item) {
  const category = item?.category;
  return typeof category === "string" && category.length > 0 ? category : UNCATEGORIZED;
}

export function getCategoryParts(item) {
  const [large = UNCATEGORIZED, small = ""] = getCategoryLabel(item).split(CATEGORY_DELIMITER);
  return { large, small };
}

import { CASH_FLOW_CONFIG, CATEGORY_DELIMITER, UNCATEGORIZED } from "./constants";

/**
 * カテゴリ文字列または明細オブジェクトから分類を返す (fixed | variable | exclude)
 * @param {string|object} categoryOrItem
 */
export const getExpenseType = (categoryOrItem) => {
  const isObj = categoryOrItem && typeof categoryOrItem === "object";
  const isTransfer = isObj ? categoryOrItem.isTransfer : false;
  const rawCategory = isObj ? categoryOrItem.category : categoryOrItem;
  const category = String(rawCategory ?? "");

  if (isTransfer) return "exclude";
  // 暗号資産の現物買付（楽天ウォレットの「現物取引」表記）は投資であり支出ではない
  if (isObj && String(categoryOrItem.name ?? "").includes("現物取引")) return "exclude";
  if (category.startsWith("特別な支出")) return "exclude";
  if (category.startsWith("現金")) return "exclude";
  if (category.startsWith("カード")) return "exclude";
  if (CASH_FLOW_CONFIG.EXCLUDE.some((k) => category.includes(k))) return "exclude";
  if (CASH_FLOW_CONFIG.FIXED.some((k) => category.includes(k))) return "fixed";
  return "variable"; // それ以外はすべて変動費
};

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
 * 「支出」の唯一の定義（月次・年次・明細で共通、年次キャッシュアウトが正）。
 * 出金かつ振替でなく、分類が除外でないもの。特別な支出は分類では
 * 除外だが実支出なので含める。生活費はこの部分集合（固定費＋変動費）。
 */
export function isCashOutEntry(item) {
  if (!item || item.isTransfer || Number(item.amount) >= 0) return false;
  return getExpenseType(item) !== "exclude" || isSpecialExpense(item);
}

export function getCategoryLabel(item) {
  const category = item?.category;
  return typeof category === "string" && category.length > 0 ? category : UNCATEGORIZED;
}

export function getCategoryParts(item) {
  const [large = UNCATEGORIZED, small = ""] = getCategoryLabel(item).split(CATEGORY_DELIMITER);
  return { large, small };
}

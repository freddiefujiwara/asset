import { getUniversityFundYen } from "./familyConfig";
import { toNumber } from "./parse";

/**
 * 資産画面（バランスシート）の3区分サマリのドメインロジック。
 * 金額は資産画面に表示している集計（カテゴリ別カードと合計）と
 * 突き合わせられるよう、画面側の集計値を入力に取る。
 */

/**
 * 60歳まで引き出せない（年齢ロックのある）資産のカテゴリ。
 * 年金（iDeCo・確定給付/確定拠出年金など）は原則60歳まで受給・引き出しが
 * できないため、「60歳前に使いやすい資産」から除く。
 */
const AGE_LOCKED_CATEGORY_KEYS = ["pensions"];
const AGE_LOCKED_LABEL = "年金（60歳まで引き出し不可）";

/**
 * 3区分サマリ。
 * - 総資産: 画面表示の総資産そのもの
 * - FIRE対象資産: 総資産 − 大学資金（設定値。第1段のFIRE進捗と共用）
 * - 60歳前に使いやすい資産: 総資産 − 年金（年齢ロック分）
 *
 * @param {object} args
 * @param {number} args.totalAssetsYen 画面表示の総資産
 * @param {Array<{key: string, amountYen: number}>} args.categoryCards カテゴリ別集計
 * @param {number} [args.universityFundYen]
 */
export function buildAssetSegments({
  totalAssetsYen,
  categoryCards,
  universityFundYen = getUniversityFundYen(),
}) {
  // toNumber (the parse layer), not bare Number(): Number(true) is 1
  // and Number([65]) is 65, which would turn deformed view-model values
  // into real readings, and Number("abc") leaks NaN into every segment.
  const total = toNumber(totalAssetsYen);
  const cards = Array.isArray(categoryCards) ? categoryCards : [];
  const ageLockedYen = cards
    .filter(
      (card) =>
        card !== null &&
        typeof card === "object" &&
        AGE_LOCKED_CATEGORY_KEYS.includes(card.key),
    )
    .reduce((sum, card) => sum + toNumber(card.amountYen), 0);

  return {
    totalAssetsYen: total,
    universityFundYen,
    fireTargetAssetsYen: Math.max(0, total - universityFundYen),
    ageLockedYen,
    ageLockedLabel: AGE_LOCKED_LABEL,
    usableBefore60Yen: Math.max(0, total - ageLockedYen),
  };
}

import { toNumber } from "./parse";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DATE_KEYS = ["日付", "date"];
const TOTAL_KEYS = ["合計", "total"];

/**
 * bs-history.csv の行を資産推移グラフ用の系列に整える。
 * GAS は CSV をそのまま { "日付": "2026-12-02", "合計": "78270686", ... } の
 * 文字列の行（新しい順）で返す。列名は英語版（date / total）に切り替わる
 * 場合があるため、どちらの列名でも読めるようにしている。
 * 数値化し、日付の昇順に並べ替える。日付が無い行と合計が空の行は落とす。
 * @param {unknown} rows
 * @returns {{ date: string, total: number, categories: Record<string, number> }[]}
 */
export function buildAssetHistory(rows) {
  if (!Array.isArray(rows)) {
    return [];
  }

  const points = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") {
      continue;
    }
    const dateRaw = DATE_KEYS.map((key) => row[key]).find((value) => value != null);
    const totalRaw = TOTAL_KEYS.map((key) => row[key]).find((value) => value != null);
    const date = typeof dateRaw === "string" ? dateRaw.trim() : "";
    if (!DATE_PATTERN.test(date) || totalRaw == null || String(totalRaw).trim() === "") {
      continue;
    }
    const categories = {};
    for (const key of Object.keys(row)) {
      if (DATE_KEYS.includes(key) || TOTAL_KEYS.includes(key)) {
        continue;
      }
      categories[key] = toNumber(row[key]);
    }
    points.push({ date, total: toNumber(totalRaw), categories });
  }

  return points.sort((a, b) => a.date.localeCompare(b.date));
}

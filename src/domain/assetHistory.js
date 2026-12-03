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

/**
 * 積み上げ棒グラフのカテゴリ定義。キーは bs-history の列名候補
 * （英語列名と、Money Forward の日本語列名の両方に対応する）。
 */
export const ASSET_COMPOSITION_CATEGORIES = [
  { key: "deposit", label: "預金・現金", color: "#38bdf8", sourceKeys: ["deposit", "預金・現金"] },
  { key: "stock", label: "株式", color: "#818cf8", sourceKeys: ["stock", "株式(現物)", "株式（現物）"] },
  { key: "fund", label: "投資信託", color: "#34d399", sourceKeys: ["fund", "投資信託"] },
  { key: "pension", label: "年金", color: "#f59e0b", sourceKeys: ["pension", "年金"] },
  { key: "crypto", label: "暗号資産", color: "#f87171", sourceKeys: ["crypto", "暗号資産"] },
  { key: "point", label: "ポイント", color: "#a78bfa", sourceKeys: ["point", "ポイント"] },
];

/**
 * 資産推移を月次（各月は最後の日の値）のカテゴリ別残高に整える。
 * 積み上げ棒グラフ用。カテゴリ列が1つも無い月は落とす。
 * @param {{ date: string, categories: Record<string, number> }[]} points buildAssetHistory の出力
 * @returns {{ month: string, total: number, segments: Record<string, number> }[]}
 */
export function buildMonthlyAssetComposition(points) {
  const byMonth = new Map();
  for (const point of Array.isArray(points) ? points : []) {
    const month = String(point?.date ?? "").slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) {
      continue;
    }
    const categories = point?.categories ?? {};
    const segments = {};
    let hasCategory = false;
    for (const def of ASSET_COMPOSITION_CATEGORIES) {
      const sourceKey = def.sourceKeys.find((key) => key in categories);
      if (sourceKey === undefined) {
        segments[def.key] = 0;
        continue;
      }
      hasCategory = true;
      segments[def.key] = Math.max(0, toNumber(categories[sourceKey]));
    }
    if (!hasCategory) {
      continue;
    }
    // points は日付の昇順なので、同じ月は最後の日の値で上書きされる。
    byMonth.set(month, segments);
  }
  return [...byMonth.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, segments]) => ({
      month,
      segments,
      total: ASSET_COMPOSITION_CATEGORIES.reduce(
        (sum, def) => sum + segments[def.key],
        0,
      ),
    }));
}

const MONTH_PATTERN = /^\d{4}-\d{2}$/;

/**
 * 年ごとの資産増減を、純収支（貯蓄分）と運用損益など（差分）に分解する。
 * 資産の増減は bs-history の年末時点（当年は最新時点）の総資産の前年差。
 * 純収支は cashFlowMonthly の年合計（収入 − 固定費 − 変動費 − 特別支出。
 * 月次集計は振替を含まない）。運用損益などは増減 − 純収支。
 * 前年の年末残高が無い年（データの初年）は増減が出せないため含めない。
 * その年の月次集計が無い場合は net / market を null にする。
 * 増減率（deltaRate / netRate / marketRate）は前年末の総資産に対する割合。
 * 先頭の行は前年末が連携初年度の部分的な残高で率が歪むため null にする。
 * @param {{ date: string, total: number }[]} points buildAssetHistory の出力
 * @param {{ month: string, income: number, fixed: number, variable: number, special: number }[]} monthly
 * @returns {{ year: string, endDate: string, yearEndTotal: number, delta: number, net: number|null, market: number|null, deltaRate: number|null, netRate: number|null, marketRate: number|null }[]}
 */
export function buildYearlyAssetChange(points, monthly) {
  const yearEnd = new Map();
  for (const point of Array.isArray(points) ? points : []) {
    const date = typeof point?.date === "string" ? point.date : "";
    if (!DATE_PATTERN.test(date)) {
      continue;
    }
    const year = date.slice(0, 4);
    const current = yearEnd.get(year);
    if (!current || date > current.date) {
      yearEnd.set(year, { date, total: toNumber(point?.total) });
    }
  }

  const netByYear = new Map();
  for (const entry of Array.isArray(monthly) ? monthly : []) {
    const month = typeof entry?.month === "string" ? entry.month : "";
    if (!MONTH_PATTERN.test(month)) {
      continue;
    }
    const year = month.slice(0, 4);
    const net =
      toNumber(entry?.income) -
      toNumber(entry?.fixed) -
      toNumber(entry?.variable) -
      toNumber(entry?.special);
    netByYear.set(year, (netByYear.get(year) ?? 0) + net);
  }

  const years = [...yearEnd.keys()].sort();
  const result = [];
  for (let i = 1; i < years.length; i += 1) {
    const year = years[i];
    const current = yearEnd.get(year);
    const previous = yearEnd.get(years[i - 1]);
    const delta = current.total - previous.total;
    const net = netByYear.has(year) ? netByYear.get(year) : null;
    const market = net == null ? null : delta - net;
    // 先頭の行（i === 1）は前年末がデータ初年の部分的な残高のため、
    // 率の分母に使うと桁違いに歪む。率なし（null）にする。
    const rateBase = i > 1 && previous.total !== 0 ? previous.total : null;
    result.push({
      year,
      endDate: current.date,
      yearEndTotal: current.total,
      delta,
      net,
      market,
      deltaRate: rateBase == null ? null : delta / rateBase,
      netRate: rateBase == null || net == null ? null : net / rateBase,
      marketRate: rateBase == null || market == null ? null : market / rateBase,
    });
  }
  return result;
}

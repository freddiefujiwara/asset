import { calculateAge } from "./family";
import {
  getSideFireAnnualIncomeYen,
  getUniversityFundYen,
  getUserBirthDate,
} from "./familyConfig";
import {
  DEFAULT_ANNUAL_RETURN_RATE,
  addMonthsToKey,
  findEarliestGraduationMonthKey,
  monthsBetween,
  projectAssetsAtMonth,
  simulateSideFirePlan,
} from "./sideFire";

// FIRE進捗（ホーム画面・バランスシート推移タブ・FIRE画面で共有）。
// 計算はすべて新エンジン（domain/sideFire.js）に委ね、ここは
// 「進捗表示の形に整える」ことだけを行う。旧エンジン時代の
// パラメータ（baseParams）は廃止し、前提は sideFire の inputs に一本化した。

export const ASSET_GOAL_YEN = 100000000;

export function selectProgressFocus({ side, full } = {}) {
  const sideAchieved = Boolean(side?.alreadyReached);
  const fullAchieved = Boolean(full?.alreadyReached);
  if (sideAchieved && fullAchieved) {
    return {
      focus: "both",
      primaryKind: null,
      secondaryKind: null,
      sideAchieved,
      fullAchieved,
    };
  }
  if (sideAchieved) {
    return {
      focus: "full",
      primaryKind: "full",
      secondaryKind: "side",
      sideAchieved,
      fullAchieved,
    };
  }
  return {
    focus: "side",
    primaryKind: "side",
    secondaryKind: "full",
    sideAchieved,
    fullAchieved,
  };
}

export function computeFireTargetAssetsYen(portfolio, universityFundYen = getUniversityFundYen()) {
  const totalAssetsYen = Number(portfolio?.totals?.assetsYen ?? 0);
  return Math.max(0, totalAssetsYen - universityFundYen);
}

// 1シナリオ分の進捗表示。卒業できる最も早い月を到達点とし、
// 必要資産は「その月に勤務フェーズで到達している資産額」とする
// （到達率＝現在の資産 ÷ その額）。
function summarizeScenarioRun(inputs, { annualIncomeYen, baseAssetsYen, annualReturnRate, ...safety }) {
  const earliest = findEarliestGraduationMonthKey(
    inputs,
    annualIncomeYen,
    annualReturnRate,
    baseAssetsYen,
    safety,
  );
  if (earliest === null) {
    return {
      reached: false,
      alreadyReached: false,
      monthsToReach: null,
      requiredAssetsYen: null,
      progressRate: null,
      gapYen: null,
    };
  }
  const monthsToReach = monthsBetween(inputs.startMonthKey, earliest);
  if (monthsToReach === 0) {
    return {
      reached: true,
      alreadyReached: true,
      monthsToReach: 0,
      requiredAssetsYen: baseAssetsYen,
      progressRate: 1,
      gapYen: 0,
    };
  }
  const requiredAssetsYen = projectAssetsAtMonth(inputs, {
    monthKey: earliest,
    annualReturnRate,
    startAssetsYen: baseAssetsYen,
    ...safety,
  });
  return {
    reached: true,
    alreadyReached: false,
    monthsToReach,
    requiredAssetsYen,
    progressRate: requiredAssetsYen > 0 ? baseAssetsYen / requiredAssetsYen : null,
    gapYen: requiredAssetsYen - baseAssetsYen,
  };
}

/**
 * FIRE進捗の本体。サイドFIREはFIRE対象資産（大学資金を除く）、
 * 完全FIREは総資産を土台にする。
 */
export function buildFireProgress({
  inputs,
  sideFireAnnualIncomeYen = getSideFireAnnualIncomeYen(),
  annualReturnRate = DEFAULT_ANNUAL_RETURN_RATE,
  ...safety
}) {
  const totalAssetsYen = inputs.totalAssetsYen;
  const fireTargetAssetsYen = inputs.fireAssetsYen;
  const universityFundYen = Math.max(0, totalAssetsYen - fireTargetAssetsYen);
  const side = summarizeScenarioRun(inputs, {
    annualIncomeYen: sideFireAnnualIncomeYen,
    baseAssetsYen: fireTargetAssetsYen,
    annualReturnRate,
    ...safety,
  });
  const full = summarizeScenarioRun(inputs, {
    annualIncomeYen: 0,
    baseAssetsYen: totalAssetsYen,
    annualReturnRate,
    ...safety,
  });
  return {
    totalAssetsYen,
    fullAssetsYen: totalAssetsYen,
    universityFundYen,
    fireTargetAssetsYen,
    sideFireAnnualIncomeYen,
    side,
    full,
    focus: selectProgressFocus({ side, full }),
  };
}

/** 月キーが妥当なスナップショット行だけを、月の昇順に並べて返す。 */
function sortedSnapshotRows(snapshots) {
  return (Array.isArray(snapshots) ? snapshots : [])
    .filter((row) => parseMonthKey(row?.month))
    .sort((a, b) => a.month.localeCompare(b.month));
}

/** "YYYY-MM" を { year, month } に分解する。不正な形式は null。 */
function parseMonthKey(monthKey) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(monthKey ?? ""));
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]) };
}

function monthKeyToIndex(monthKey) {
  const parsed = parseMonthKey(monthKey);
  /* v8 ignore next -- defensive: callers only pass months that passed parseMonthKey */
  if (!parsed) return null;
  return parsed.year * 12 + (parsed.month - 1);
}

/**
 * スナップショットの月末時点の年齢。
 * 現在の年齢をそのまま使うと過去の時点ほど到達までの猶予を短く見積もるため、
 * 生年月日からその月の年齢を逆算する。
 */
export function ageAtSnapshotMonth(monthKey) {
  const parsed = parseMonthKey(monthKey);
  if (!parsed) return null;
  // 月末日を基準にする（節目の年齢表示と同じ流儀）。
  return calculateAge(getUserBirthDate(), new Date(parsed.year, parsed.month, 0));
}

function projectAtSnapshot(row, { inputs, sideFireAnnualIncomeYen, annualReturnRate, ...safety }) {
  const totalAssetsYen = Math.max(0, Number(row?.totalAssetsYen ?? 0));
  const universityFundYen = Math.max(0, inputs.totalAssetsYen - inputs.fireAssetsYen);
  const fireTargetAssetsYen = Math.max(0, totalAssetsYen - universityFundYen);
  // その月の実績（12か月平均の生活費・収入）があれば差し替える。
  // 収入は世帯合算のため、差し替えた場合は妻の給与を二重に数えない。
  const retroInputs = {
    ...inputs,
    startMonthKey: row.month,
    totalAssetsYen,
    fireAssetsYen: fireTargetAssetsYen,
    riskAssetsYen:
      inputs.totalAssetsYen > 0
        ? (inputs.riskAssetsYen || 0) * (totalAssetsYen / inputs.totalAssetsYen)
        : 0,
    spendingAnnualYen:
      row?.livingCost12mAvgYen > 0 ? row.livingCost12mAvgYen * 12 : inputs.spendingAnnualYen,
    userSalaryAnnualYen:
      row?.income12mAvgYen > 0 ? row.income12mAvgYen * 12 : inputs.userSalaryAnnualYen,
    spouseSalaryAnnualYen: row?.income12mAvgYen > 0 ? 0 : inputs.spouseSalaryAnnualYen,
  };
  const toProjection = (annualIncomeYen, baseAssetsYen) => {
    const earliest = findEarliestGraduationMonthKey(
      retroInputs,
      annualIncomeYen,
      annualReturnRate,
      baseAssetsYen,
      safety,
    );
    if (earliest === null) {
      return { reached: false, alreadyReached: false, monthsToReach: null, projectedMonth: null };
    }
    return {
      reached: true,
      alreadyReached: earliest === row.month,
      monthsToReach: monthsBetween(row.month, earliest),
      projectedMonth: earliest,
    };
  };
  return {
    month: row.month,
    fireTargetAssetsYen,
    side: toProjection(sideFireAnnualIncomeYen, fireTargetAssetsYen),
    full: toProjection(0, totalAssetsYen),
  };
}

/**
 * 先月比の「見込みが何か月近づいたか」。
 * 到達見込みの絶対月どうしの差で数えるため、単に1か月経っただけでは
 * ゼロにもならず、到達までの月数の減りから経過分を引いた値になる。
 * 前月がすでに到達可能な水準だった場合や、どちらかが見込みなしの場合は null。
 */
function projectionDeltaMonths(previous, latest) {
  /* v8 ignore next -- defensive: only called with both points present */
  if (!previous || !latest) return null;
  if (previous.alreadyReached) return null;
  if (!previous.projectedMonth || !latest.projectedMonth) return null;
  return monthKeyToIndex(previous.projectedMonth) - monthKeyToIndex(latest.projectedMonth);
}

/**
 * スナップショット各月の到達見込み時期の推移を作る。
 * スナップショットには当時の見込みが保存されていないため、各月の資産・収支を
 * 現在の前提でエンジンに差し替えて振り返り計算する（当時の表示の再現ではない）。
 * 行が1件だけの間は hasTrend=false で、先月比（delta）も出さない。
 */
export function buildProjectionTrend(
  snapshots,
  {
    inputs,
    sideFireAnnualIncomeYen = getSideFireAnnualIncomeYen(),
    annualReturnRate = DEFAULT_ANNUAL_RETURN_RATE,
    ...safety
  } = {},
) {
  const rows = sortedSnapshotRows(snapshots);
  const points = rows.map((row) =>
    projectAtSnapshot(row, { inputs, sideFireAnnualIncomeYen, annualReturnRate, ...safety }),
  );
  const hasTrend = points.length >= 2;
  const previous = points[points.length - 2];
  const latest = points[points.length - 1];
  return {
    hasTrend,
    points,
    delta: {
      side: hasTrend ? projectionDeltaMonths(previous?.side, latest?.side) : null,
      full: hasTrend ? projectionDeltaMonths(previous?.full, latest?.full) : null,
    },
  };
}

/**
 * 負債残高の将来推移の近似。
 * 現在の負債のうち住宅ローン相当分は、完済月までの残り月数×毎月返済額を
 * 現在残高の上限として見積もり、毎月返済額ずつ均等に減るものとする
 * （利息を分離できないため元金均等返済の近似。実際の残高推移とは異なる）。
 * ローン以外の負債は一定とみなす。返済額・完済月が無い場合は負債全体を一定とする。
 */
export function projectLiabilitiesYen({
  currentLiabilitiesYen,
  mortgageMonthlyPayment,
  mortgagePayoffDate,
  startMonthKey,
  monthOffset,
}) {
  const total = Math.max(0, Number(currentLiabilitiesYen ?? 0));
  const payment = Math.max(0, Number(mortgageMonthlyPayment ?? 0));
  if (!payment || !mortgagePayoffDate || !parseMonthKey(mortgagePayoffDate) || !parseMonthKey(startMonthKey)) {
    return total;
  }
  const remainingMonths = Math.max(
    0,
    monthKeyToIndex(mortgagePayoffDate) - monthKeyToIndex(startMonthKey) + 1,
  );
  const mortgageBalance = Math.min(total, payment * remainingMonths);
  const otherLiabilities = total - mortgageBalance;
  return otherLiabilities + Math.max(0, mortgageBalance - payment * monthOffset);
}

/**
 * 現在の資産から、金融資産1億円・純金融資産1億円の達成度と見込みを作る。
 * 推移は新エンジンの勤務フェーズ（卒業しない前提の蓄積）で作り、
 * 純資産は負債の近似推移を差し引く。
 */
export function buildAssetGoals({
  inputs,
  portfolio,
  annualReturnRate = DEFAULT_ANNUAL_RETURN_RATE,
  ...safety
}) {
  const totalAssetsYen = Number(portfolio?.totals?.assetsYen ?? 0);
  const liabilitiesYen = Number(portfolio?.totals?.liabilitiesYen ?? 0);
  const startMonthKey = inputs.startMonthKey;
  const plan = simulateSideFirePlan(inputs, {
    // 卒業月をはるか先に置き、勤務フェーズの蓄積だけを回す。
    graduationMonthKey: addMonthsToKey(startMonthKey, 1200),
    sideAnnualIncomeYen: 0,
    annualReturnRate,
    startAssetsYen: totalAssetsYen,
    recordMonthly: true,
    ...safety,
  });
  const monthly = plan.monthly;
  const series = monthly.map((point, index) => {
    const liabilities = Math.round(
      projectLiabilitiesYen({
        currentLiabilitiesYen: liabilitiesYen,
        mortgageMonthlyPayment: inputs.mortgageMonthlyYen,
        mortgagePayoffDate: inputs.mortgagePayoffMonthKey,
        startMonthKey,
        monthOffset: index,
      }),
    );
    return {
      monthOffset: index,
      monthKey: point.monthKey,
      totalAssetsYen: point.assetsYen,
      liabilitiesYen: liabilities,
      netAssetsYen: point.assetsYen - liabilities,
    };
  });

  const summarize = (currentYen, pick) => {
    if (currentYen >= ASSET_GOAL_YEN) {
      return {
        reached: true,
        alreadyReached: true,
        monthsToReach: 0,
        projectedMonth: startMonthKey,
        progressRate: currentYen / ASSET_GOAL_YEN,
      };
    }
    const reachedIndex = series.findIndex((row) => pick(row) >= ASSET_GOAL_YEN);
    if (reachedIndex < 0) {
      return {
        reached: false,
        alreadyReached: false,
        monthsToReach: null,
        projectedMonth: null,
        progressRate: currentYen / ASSET_GOAL_YEN,
      };
    }
    return {
      reached: true,
      alreadyReached: false,
      monthsToReach: reachedIndex,
      projectedMonth: series[reachedIndex].monthKey,
      progressRate: currentYen / ASSET_GOAL_YEN,
    };
  };

  const netAssetsYen = totalAssetsYen - liabilitiesYen;
  return {
    goalYen: ASSET_GOAL_YEN,
    totalAssetsYen,
    liabilitiesYen,
    netAssetsYen,
    total: summarize(totalAssetsYen, (row) => row.totalAssetsYen),
    net: summarize(netAssetsYen, (row) => row.netAssetsYen),
    series,
  };
}

/**
 * 3目標を1つのグラフで見るための系列を組み立てる。
 * 実績（総資産）は Money Forward の資産推移（history、月ごとに最後の日の値）と
 * 月次スナップショットを月単位でつないだもの（同じ月はスナップショット優先）、
 * 実績（純資産）はスナップショットのみ。見込みは buildAssetGoals の系列。
 * 見込みは、両目標の到達月（遅い方）＋24か月で打ち切り、どちらも見込みが
 * 立たない場合は開始から360か月（30年）までとする。
 */
export function buildGoalChartData({ snapshots, history, assetGoals, fullRequiredAssetsYen, sideRequiredAssetsYen }) {
  const rows = sortedSnapshotRows(snapshots);
  const snapshotMonths = new Set(rows.map((row) => row.month));
  const historyByMonth = new Map();
  for (const point of Array.isArray(history) ? history : []) {
    const month = String(point?.date ?? "").slice(0, 7);
    if (!parseMonthKey(month)) continue;
    const value = Number(point?.total);
    if (!Number.isFinite(value)) continue;
    // history は日付の昇順なので、同じ月は最後の日の値で上書きされる。
    historyByMonth.set(month, Math.max(0, value));
  }
  const actualTotal = [
    ...[...historyByMonth.entries()]
      .filter(([month]) => !snapshotMonths.has(month))
      .map(([month, value]) => ({ month, value })),
    ...rows.map((row) => ({
      month: row.month,
      value: Math.max(0, Number(row.totalAssetsYen ?? 0)),
    })),
  ].sort((a, b) => a.month.localeCompare(b.month));
  const actualNet = rows.map((row) => ({
    month: row.month,
    value: Math.max(
      0,
      Number(row.totalAssetsYen ?? 0) - Number(row.totalLiabilitiesYen ?? 0),
    ),
  }));

  const series = Array.isArray(assetGoals?.series) ? assetGoals.series : [];
  const reachOffsets = [assetGoals?.total, assetGoals?.net]
    .filter((goal) => goal?.reached)
    .map((goal) => goal.monthsToReach);
  const cutoff =
    reachOffsets.length === 2 ? Math.max(...reachOffsets) + 24 : 360;
  const projected = series.filter((row) => row.monthOffset <= cutoff);
  const projectedTotal = projected.map((row) => ({
    month: row.monthKey,
    value: row.totalAssetsYen,
  }));
  const projectedNet = projected.map((row) => ({
    month: row.monthKey,
    value: row.netAssetsYen,
  }));

  return {
    goalYen: ASSET_GOAL_YEN,
    fullRequiredAssetsYen: fullRequiredAssetsYen ?? null,
    sideRequiredAssetsYen: sideRequiredAssetsYen ?? null,
    actualTotal,
    actualNet,
    projectedTotal,
    projectedNet,
  };
}

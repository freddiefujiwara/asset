import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { usePortfolioData } from "@/composables/usePortfolioData";
import {
  filterCashFlow,
  getKPIs,
  aggregateByMonth,
  getUniqueLargeCategories,
  getUniqueSmallCategories,
  sortCashFlow,
  buildBaselineProfile,
  buildMonthCategoryDetails,
  buildMonthlyAggregates,
} from "@/domain/cashFlow";
import { getPast12MonthSummary } from "@/domain/fire";
import { shiftMonthKey } from "@/domain/home";

const MAX_COPY_TARGET_MONTHS = 13;
const DISPLAY_MONTHS_COUNT = 12;

// キャッシュフローの状態（タブ・月・絞り込み・並び順）は URL が正本。
// 月次: /cash-flow/YYYYMM、年次: /cash-flow/yearly、
// 明細: /cash-flow/detail/YYYYMM/filter/sort（月が「すべて」は all）。
// filter は + でつないだトークン列（t:種別、l:大カテゴリ、s:小カテゴリ、
// q:検索語、x:振替を含めない）。何も無ければ all。
// sort は <キー>-<向き>（例 date-desc）。値の中の記号は percent-encode する。
// P/L のアコーディオンの開閉は ?open=<区分キー> で表す。明細の URL にも
// 引き継ぎ、「月次に戻る」やブラウザの戻るで同じ開閉状態に戻れるようにする。
const SORT_KEYS = ["date", "amount", "name", "category", "isTransfer"];
const TYPE_FILTERS = ["fixed", "variable", "exclude"];
const PL_SECTIONS = ["income", "fixed", "variable", "special"];

const safeDecode = (value) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const monthKeyToParam = (month) => (month ? month.replace("-", "") : "all");
const monthParamToKey = (param) =>
  /^\d{6}$/.test(param ?? "") ? `${param.slice(0, 4)}-${param.slice(4)}` : "";

function parseFilterSegment(segment) {
  const filters = { type: "", large: "", small: "", search: "", includeTransfers: true };
  if (!segment || segment === "all") {
    return filters;
  }
  segment.split("+").forEach((token) => {
    if (token === "x") {
      filters.includeTransfers = false;
      return;
    }
    const sep = token.indexOf(":");
    if (sep < 1) {
      return;
    }
    const key = token.slice(0, sep);
    const value = safeDecode(token.slice(sep + 1));
    if (key === "t") {
      filters.type = TYPE_FILTERS.includes(value) ? value : "";
    } else if (key === "l") {
      filters.large = value;
    } else if (key === "s") {
      filters.small = value;
    } else if (key === "q") {
      filters.search = value;
    }
  });
  return filters;
}

function buildFilterSegment({ type, large, small, search, includeTransfers }) {
  const tokens = [];
  if (type) tokens.push(`t:${encodeURIComponent(type)}`);
  if (large) tokens.push(`l:${encodeURIComponent(large)}`);
  if (small) tokens.push(`s:${encodeURIComponent(small)}`);
  if (search) tokens.push(`q:${encodeURIComponent(search)}`);
  if (!includeTransfers) tokens.push("x");
  return tokens.length ? tokens.join("+") : "all";
}

function parseSortSegment(segment) {
  const sep = (segment ?? "").lastIndexOf("-");
  const key = sep > 0 ? segment.slice(0, sep) : "";
  const order = sep > 0 ? segment.slice(sep + 1) : "";
  return {
    key: SORT_KEYS.includes(key) ? key : "date",
    order: order === "asc" ? "asc" : "desc",
  };
}

// route.fullPath の先頭（? や # の前）が、まだ encode されたままのパス。
const encodedPathOf = (fullPath) => (fullPath ?? "").split(/[?#]/)[0];
// # の前まで（パス＋クエリ）。?open= まで含めて URL を比べるために使う。
const pathAndQueryOf = (fullPath) => (fullPath ?? "").split("#")[0];

// 「パス＋クエリ」文字列を vue-router の location 形に直す。パスに
// クエリ文字列を含めて渡すと vue-router がクエリを落としてしまうため、
// クエリは必ず query フィールドに分けて渡す。
const locationOf = (target, hash) => {
  const [path, queryString] = target.split("?");
  const location = { path, hash };
  if (queryString) {
    location.query = Object.fromEntries(new URLSearchParams(queryString));
  }
  return location;
};

function parseOpenParam(fullPath) {
  const query = (fullPath ?? "").split("#")[0].split("?")[1] ?? "";
  const token = query.split("&").find((part) => part.startsWith("open="));
  const value = token ? token.slice("open=".length) : "";
  return PL_SECTIONS.includes(value) ? value : "";
}

function parseCashFlowPath(fullPath) {
  const segments = encodedPathOf(fullPath).split("/").filter((part) => part.length > 0);
  if (segments[0] !== "cash-flow") {
    return null;
  }
  const open = parseOpenParam(fullPath);
  if (segments.length === 1) {
    return { tab: "monthly", month: "", open };
  }
  if (segments.length === 2 && segments[1] === "yearly") {
    return { tab: "yearly", open };
  }
  if (segments.length === 2 && segments[1] === "detail") {
    // /cash-flow/detail は明細の入口。素の明細（全月・絞り込みなし）として
    // 読み、URL は正規形（/detail/all/all/date-desc）へ寄せる。
    return { tab: "detail", month: "", filters: parseFilterSegment("all"), sort: parseSortSegment(""), open };
  }
  if (segments.length === 2) {
    return { tab: "monthly", month: monthParamToKey(segments[1]), open };
  }
  if (segments.length === 5 && segments[1] === "detail") {
    return {
      tab: "detail",
      month: monthParamToKey(segments[2]),
      filters: parseFilterSegment(segments[3]),
      sort: parseSortSegment(segments[4]),
      open,
    };
  }
  return null;
}

function buildCashFlowPath({ tab, month, filters, sortKey, sortOrder, open = "" }) {
  if (tab === "yearly") {
    return "/cash-flow/yearly";
  }
  const suffix = PL_SECTIONS.includes(open) ? `?open=${open}` : "";
  if (tab === "detail") {
    return `/cash-flow/detail/${monthKeyToParam(month)}/${buildFilterSegment(filters)}/${sortKey}-${sortOrder}${suffix}`;
  }
  return `${month ? `/cash-flow/${monthKeyToParam(month)}` : "/cash-flow"}${suffix}`;
}

/**
 * Manage state and actions for the Cash Flow page.
 * This keeps the Vue view simple.
 */
export function useCashFlowViewModel() {
  const route = useRoute();
  const router = useRouter();
  const { data, loading, error, rawResponse, store } = usePortfolioData();

  // 月次タブは月別集計だけで表示できるため、全明細（full）への昇格は
  // 明細タブを開いたときだけ行う（full は約5.5MBあり、月次の表示を
  // 待たせないため）。FIRE 側は自画面で昇格する。
  // 収入の推移（源泉徴収票）もこの画面で表示するため、あわせて取得する
  // （共有モードでも取得できる。GAS側は共有トークンでも action=income を返す）。
  const incomeRows = computed(() => store.income ?? []);
  const incomeLoading = computed(() => store.incomeLoading);
  onMounted(() => {
    store.fetchIncome();
  });

  const monthFilter = ref("");
  const typeFilter = ref("");
  const largeCategoryFilter = ref("");
  const smallCategoryFilter = ref("");
  const searchFilter = ref("");
  const includeTransfers = ref(true);
  const sortKey = ref("date");
  const sortOrder = ref("desc");

  // 画面の役割を「月次（月の収支の確認）」「明細（明細の検索）」
  // 「年次（収入の推移）」の3タブに分ける。
  const activeTab = ref("monthly");
  // 明細タブは全明細が要るため、開いた時点で full へ昇格させる。
  watch(activeTab, (tab) => {
    if (tab === "detail") {
      store?.ensureFullData?.();
    }
  });
  // 月次タブで表示する月。データが来たら最新の明細がある月に合わせる。
  const selectedMonth = ref("");
  // P/L のアコーディオンで開いている区分（"" は全部閉じている）。
  // 明細にいる間も保持し、月次へ戻ったときに同じ状態を復元する。
  const plOpenSection = ref("");

  // 画面の対象は、最新の明細がある月を基準に直近12か月分だけにする
  // （全期間分は明細一覧もグラフも重く、古い月の確認は不要なため）。
  // ストアのデータ自体は全期間のままで、FIRE計算など他画面には影響しない。
  const cashFlowRaw = computed(() => {
    const rows = data.value?.cashFlow ?? [];
    if (!rows.length) return rows;
    const latestMonth = rows.reduce((max, row) => {
      const month = String(row?.date ?? "").slice(0, 7);
      return month > max ? month : max;
    }, "");
    if (!latestMonth) return rows;
    const cutoff = shiftMonthKey(latestMonth, -(DISPLAY_MONTHS_COUNT - 1));
    return rows.filter((row) => String(row?.date ?? "").slice(0, 7) >= cutoff);
  });

  const filteredCashFlow = computed(() => {
    const filtered = filterCashFlow(cashFlowRaw.value, {
      month: monthFilter.value,
      type: typeFilter.value,
      largeCategory: largeCategoryFilter.value,
      smallCategory: smallCategoryFilter.value,
      search: searchFilter.value,
      includeTransfers: includeTransfers.value,
    });
    return sortCashFlow(filtered, sortKey.value, sortOrder.value);
  });

  const hasActiveFilters = computed(() =>
    Boolean(monthFilter.value || typeFilter.value || largeCategoryFilter.value || smallCategoryFilter.value || searchFilter.value),
  );

  // 月次タブを開くときは、いつも入口（/cash-flow）と同じ最新の月から
  // 始める。前に見ていた月は引き継がない。
  const openMonthlyTab = () => {
    const months = monthlyAggregates.value;
    if (months.length > 0) {
      selectedMonth.value = months[months.length - 1].month;
    }
    plOpenSection.value = "";
    activeTab.value = "monthly";
  };

  // 明細タブを開くときは、いつも素の明細（全月・絞り込みなし・
  // 新しい順）から始める。前回の絞り込みは引き継がない。
  const openDetailTab = () => {
    resetFilters();
    sortKey.value = "date";
    sortOrder.value = "desc";
    plOpenSection.value = "";
    activeTab.value = "detail";
  };

  // 「月次に戻る」は、明細で見ている月の月次 URL へ進む。
  // アコーディオンの開閉状態も引き継ぎ、同じ見た目に戻れるようにする。
  const backToMonthly = () => {
    const month = monthFilter.value || selectedMonth.value;
    const path = buildCashFlowPath({ tab: "monthly", month, open: plOpenSection.value });
    router.push(locationOf(path, route.hash));
  };

  // P/L のアコーディオンでカテゴリを押したときの遷移。選んだ月と
  // そのカテゴリ（大/小）で絞った明細 URL へ履歴を積んで進む
  // （状態は URL から復元される。ブラウザの戻るで月次へ戻れる）。
  // 明細 URL にも開いていた区分（?open=）を引き継ぎ、「月次に戻る」
  // でも同じアコーディオンが開いた状態に戻れるようにする。
  // ラベルは集計側の「大カテゴリ/小カテゴリ」表記で、小が無い場合は大だけ。
  const jumpToCategoryDetail = ({ section = "", label = "" } = {}) => {
    const [largeCategory = "", ...rest] = String(label ?? "").split("/");
    const open = PL_SECTIONS.includes(section) ? section : "";
    if (open) {
      plOpenSection.value = open;
    }
    const path = buildCashFlowPath({
      tab: "detail",
      month: selectedMonth.value,
      filters: {
        type: "",
        large: largeCategory,
        small: rest.join("/"),
        search: "",
        includeTransfers: includeTransfers.value,
      },
      sortKey: sortKey.value,
      sortOrder: sortOrder.value,
      open,
    });
    if (path !== pathAndQueryOf(route.fullPath)) {
      router.push(locationOf(path, route.hash));
    }
  };

  // 月次タブの土台は月別集計（GAS の cashFlowMonthly）。明細が
  // recent スコープ（直近2か月）しか無くても、集計は全期間分あるため
  // 「いつも」の基準も選んだ月の実額も正しく出せる。集計が無いデータ
  // （移行期間・モック）では明細から同じ形を組み立てる。
  const monthlyAggregates = computed(
    () => data.value?.cashFlowMonthly ?? buildMonthlyAggregates(cashFlowRaw.value),
  );

  // 「いつも」の姿（差を見るための基準）。窓は当月を除く直近12か月。
  const baselineProfile = computed(() => buildBaselineProfile(monthlyAggregates.value));

  // P/L のアコーディオンで開く、選んだ月のカテゴリ別内訳。
  const monthDetails = computed(() =>
    buildMonthCategoryDetails(monthlyAggregates.value, selectedMonth.value),
  );

  // 月次タブの数字は、フィルターではなく「選んだ月」の実額で固定する。
  const monthAggregate = computed(
    () => monthlyAggregates.value.find((row) => row.month === selectedMonth.value) ?? null,
  );
  const monthTotals = computed(() => {
    const row = monthAggregate.value;
    const income = row?.income ?? 0;
    const fixed = row?.fixed ?? 0;
    const variable = row?.variable ?? 0;
    const special = row?.special ?? 0;
    const expense = fixed + variable + special;
    return { income, expense, net: income - expense, fixed, variable, special };
  });
  const isCurrentMonth = computed(() => {
    if (!selectedMonth.value) return false;
    const now = new Date();
    return selectedMonth.value === `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });

  const kpis = computed(() => getKPIs(filteredCashFlow.value));
  const monthlyData = computed(() => aggregateByMonth(hasActiveFilters.value ? filteredCashFlow.value : cashFlowRaw.value, { includeNet: !hasActiveFilters.value }));

  // 月次タブの移動は月別集計の月で決める（明細の範囲に引きずられない）。
  // 画面の対象期間は従来どおり直近12か月。
  const uniqueMonths = computed(() =>
    monthlyAggregates.value
      .map((row) => row.month)
      .slice(-DISPLAY_MONTHS_COUNT)
      .reverse(),
  );
  // 月次タブの初期表示は、最新の明細がある月にする。
  watch(
    uniqueMonths,
    (months) => {
      if (!selectedMonth.value && months.length) {
        selectedMonth.value = months[0];
      }
    },
    { immediate: true },
  );
  // URL で指定された月に集計が無い（古い・誤った URL）ときは最新の月へ寄せる。
  // データがまだ無い間は判定しない（読み込み中の URL を壊さないため）。
  watch(monthlyAggregates, (aggregates) => {
    if (!aggregates.length || activeTab.value !== "monthly" || !selectedMonth.value) {
      return;
    }
    if (!aggregates.some((row) => row.month === selectedMonth.value)) {
      selectedMonth.value = aggregates[aggregates.length - 1].month;
    }
  });
  // 月次タブの前月・次月移動（uniqueMonths は新しい順）。
  const selectedMonthIndex = computed(() => uniqueMonths.value.indexOf(selectedMonth.value));
  const canGoNextMonth = computed(() => selectedMonthIndex.value > 0);
  const canGoPrevMonth = computed(
    () => selectedMonthIndex.value >= 0 && selectedMonthIndex.value < uniqueMonths.value.length - 1,
  );
  const goNextMonth = () => {
    if (canGoNextMonth.value) selectedMonth.value = uniqueMonths.value[selectedMonthIndex.value - 1];
  };
  const goPrevMonth = () => {
    if (canGoPrevMonth.value) selectedMonth.value = uniqueMonths.value[selectedMonthIndex.value + 1];
  };
  const copyTargetMonths = computed(() => uniqueMonths.value.slice(0, MAX_COPY_TARGET_MONTHS));
  const uniqueLargeCategories = computed(() => getUniqueLargeCategories(cashFlowRaw.value));
  const uniqueSmallCategories = computed(() => getUniqueSmallCategories(cashFlowRaw.value, largeCategoryFilter.value));

  /**
   * Update sort key and order from table event.
   */
  const handleSort = ({ key, order }) => {
    sortKey.value = key;
    sortOrder.value = order;
  };

  /**
   * Read raw API object and split mfcf and other fields.
   */
  const getSplitResponse = () => {
    if (!rawResponse.value || typeof rawResponse.value !== "object") return null;
    const root = rawResponse.value;
    const target = root?.data && typeof root.data === "object" ? root.data : root;
    if (!target || typeof target !== "object") return null;
    const { mfcf, ...others } = target;
    return { mfcf, others };
  };

  /**
   * Build monthly mfcf JSON text for copy action.
   */
  const getMonthlyMfcfJson = (month) => {
    const split = getSplitResponse();
    if (!split) return "[]";
    const mfcfRows = Array.isArray(split.mfcf) ? split.mfcf : [];
    return JSON.stringify(mfcfRows.filter((item) => item?.date?.startsWith(month)), null, 2);
  };

  /**
   * Build past 12 month summary JSON text for copy action.
   */
  const getPast12MonthSummaryJson = () => JSON.stringify(getPast12MonthSummary(cashFlowRaw.value), null, 2);

  /**
   * Reset all filters to default values.
   */
  const resetFilters = () => {
    monthFilter.value = "";
    typeFilter.value = "";
    largeCategoryFilter.value = "";
    smallCategoryFilter.value = "";
    searchFilter.value = "";
    includeTransfers.value = true;
  };

  // URL → 状態。開いたときと、ブラウザの戻る・進むや外部からの遷移で
  // URL が変わったときに状態を合わせる。
  const applyRouteState = () => {
    const parsed = parseCashFlowPath(route.fullPath);
    if (!parsed) {
      return;
    }
    activeTab.value = parsed.tab;
    plOpenSection.value = parsed.open;
    if (parsed.tab === "monthly" && parsed.month) {
      selectedMonth.value = parsed.month;
    }
    if (parsed.tab === "detail") {
      monthFilter.value = parsed.month;
      typeFilter.value = parsed.filters.type;
      largeCategoryFilter.value = parsed.filters.large;
      smallCategoryFilter.value = parsed.filters.small;
      searchFilter.value = parsed.filters.search;
      includeTransfers.value = parsed.filters.includeTransfers;
      sortKey.value = parsed.sort.key;
      sortOrder.value = parsed.sort.order;
    }
  };

  // 状態 → URL。状態から組み立てた URL が今の URL と同じなら何もしない
  // （URL から状態を復元した直後は一致するので、ループにならない）。
  // 共有トークンの #share ハッシュは遷移でも落とさない。
  const navigateToCurrentState = () => {
    const target = buildCashFlowPath({
      tab: activeTab.value,
      month: activeTab.value === "detail" ? monthFilter.value : selectedMonth.value,
      filters: {
        type: typeFilter.value,
        large: largeCategoryFilter.value,
        small: smallCategoryFilter.value,
        search: searchFilter.value,
        includeTransfers: includeTransfers.value,
      },
      sortKey: sortKey.value,
      sortOrder: sortOrder.value,
      open: plOpenSection.value,
    });
    if (target === pathAndQueryOf(route.fullPath)) {
      return;
    }
    router.replace(locationOf(target, route.hash));
  };
  watch(
    [
      activeTab,
      selectedMonth,
      plOpenSection,
      monthFilter,
      typeFilter,
      largeCategoryFilter,
      smallCategoryFilter,
      searchFilter,
      includeTransfers,
      sortKey,
      sortOrder,
    ],
    navigateToCurrentState,
  );
  watch(() => route.fullPath, () => {
    applyRouteState();
  });
  applyRouteState();
  // データが既に手元にあり月が決まっている場合（入口 /cash-flow など）は、
  // ここで URL へ寄せておく。以後の変化は上の watch が追う。
  navigateToCurrentState();

  return {
    loading,
    error,
    monthFilter,
    typeFilter,
    largeCategoryFilter,
    smallCategoryFilter,
    searchFilter,
    includeTransfers,
    sortKey,
    sortOrder,
    filteredCashFlow,
    hasActiveFilters,
    kpis,
    monthlyData,
    uniqueMonths,
    copyTargetMonths,
    uniqueLargeCategories,
    uniqueSmallCategories,
    handleSort,
    getMonthlyMfcfJson,
    getPast12MonthSummaryJson,
    resetFilters,
    incomeRows,
    incomeLoading,
    activeTab,
    selectedMonth,
    plOpenSection,
    monthTotals,
    isCurrentMonth,
    canGoPrevMonth,
    canGoNextMonth,
    goPrevMonth,
    goNextMonth,
    baselineProfile,
    monthDetails,
    openMonthlyTab,
    openDetailTab,
    backToMonthly,
    jumpToCategoryDetail,
  };
}

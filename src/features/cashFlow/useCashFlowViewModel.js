import { computed, onMounted, ref, watch } from "vue";
import { usePortfolioData } from "@/composables/usePortfolioData";
import {
  filterCashFlow,
  getKPIs,
  aggregateByMonth,
  aggregateByCategory,
  getUniqueMonths,
  getUniqueLargeCategories,
  getUniqueSmallCategories,
  sortCashFlow,
  getRecentAverages,
  buildCashFlowReview,
} from "@/domain/cashFlow";
import { getPast12MonthSummary } from "@/domain/fire";
import { shiftMonthKey } from "@/domain/home";

const MAX_COPY_TARGET_MONTHS = 13;
const PAST_MONTH_LOOKBACK_COUNT = 12;
const DISPLAY_MONTHS_COUNT = 12;

/**
 * Manage state and actions for the Cash Flow page.
 * This keeps the Vue view simple.
 */
export function useCashFlowViewModel() {
  const { data, loading, error, rawResponse, store } = usePortfolioData();

  // This screen lists every mfcf row; upgrade a recent-scope
  // dataset to the full history when the screen is shown.
  // 収入の推移（源泉徴収票）もこの画面で表示するため、あわせて取得する
  // （共有モードでも取得できる。GAS側は共有トークンでも action=income を返す）。
  const incomeRows = computed(() => store.income ?? []);
  const incomeLoading = computed(() => store.incomeLoading);
  onMounted(() => {
    store.ensureFullData();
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
  // 月次タブで表示する月。データが来たら最新の明細がある月に合わせる。
  const selectedMonth = ref("");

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

  const monthlyLiving = computed(() => data.value?.cashFlowMonthlyLiving ?? []);
  const reviewList = computed(() =>
    buildCashFlowReview(cashFlowRaw.value, new Date(), monthlyLiving.value),
  );

  /**
   * Jump from the review list to the month's detail rows for one category.
   */
  const showReviewCategory = (largeCategory) => {
    monthFilter.value = reviewList.value.month;
    typeFilter.value = "";
    largeCategoryFilter.value = largeCategory;
    smallCategoryFilter.value = "";
    searchFilter.value = "";
    activeTab.value = "detail";
  };

  // 月次タブの数字は、フィルターではなく「選んだ月」で固定する。
  const monthRows = computed(() =>
    selectedMonth.value
      ? cashFlowRaw.value.filter((row) => String(row?.date ?? "").slice(0, 7) === selectedMonth.value)
      : [],
  );
  const monthKpis = computed(() => getKPIs(monthRows.value));
  const monthCategoryPieData = computed(() => aggregateByCategory(monthRows.value));

  /**
   * Jump from the monthly pie chart to the detail rows of that category.
   */
  const openDetailForCategory = (label) => {
    const [large, small = ""] = label.split("/");
    monthFilter.value = selectedMonth.value;
    typeFilter.value = "";
    largeCategoryFilter.value = large;
    smallCategoryFilter.value = small;
    searchFilter.value = "";
    activeTab.value = "detail";
  };

  const kpis = computed(() => getKPIs(filteredCashFlow.value));
  const monthlyData = computed(() => aggregateByMonth(hasActiveFilters.value ? filteredCashFlow.value : cashFlowRaw.value, { includeNet: !hasActiveFilters.value }));
  // 月次収支推移グラフは直近12か月だけを表示する（全期間だと潰れて読めないため）。
  const recentMonthlyData = computed(() => monthlyData.value.slice(-12));

  const showPastAverage = computed(() => !monthFilter.value);
  const pastAverages = computed(() => {
    if (!showPastAverage.value) return null;
    const now = new Date();
    const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const historicalData = monthlyData.value.filter((d) => d.month !== currentMonthKey);
    return getRecentAverages(historicalData, PAST_MONTH_LOOKBACK_COUNT);
  });

  const uniqueMonths = computed(() => getUniqueMonths(cashFlowRaw.value));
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
    reviewList,
    showReviewCategory,
    kpis,
    monthlyData,
    recentMonthlyData,
    pastAverages,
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
    monthKpis,
    monthCategoryPieData,
    openDetailForCategory,
  };
}

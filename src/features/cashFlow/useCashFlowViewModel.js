import { computed, onMounted, ref, watch } from "vue";
import { usePortfolioData } from "@/composables/usePortfolioData";
import {
  filterCashFlow,
  getKPIs,
  aggregateByMonth,
  getUniqueMonths,
  getUniqueLargeCategories,
  getUniqueSmallCategories,
  sortCashFlow,
  buildCashFlowReview,
  summarizeReviewConclusion,
  buildBaselineProfile,
  buildMonthFaces,
} from "@/domain/cashFlow";
import { getPast12MonthSummary } from "@/domain/fire";
import { shiftMonthKey } from "@/domain/home";

const MAX_COPY_TARGET_MONTHS = 13;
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
  // 月次タブの先頭に出す結論（先月・確定分の判定）。
  const monthlyConclusion = computed(() => summarizeReviewConclusion(reviewList.value));

  /**
   * 掘る（役割2）: 「いつも」や「差」の行から、明細タブを該当の
   * 月・カテゴリで開く。月や小カテゴリは省略できる。
   */
  const openDetail = ({ month = "", largeCategory = "", smallCategory = "" } = {}) => {
    monthFilter.value = month;
    typeFilter.value = "";
    largeCategoryFilter.value = largeCategory;
    smallCategoryFilter.value = smallCategory;
    searchFilter.value = "";
    activeTab.value = "detail";
  };

  /**
   * Jump from the review list to the month's detail rows for one category.
   */
  const showReviewCategory = (largeCategory) => {
    openDetail({ month: reviewList.value.month, largeCategory });
  };

  // 明細へ飛ぶときの帰り先（月次タブで見ていた月とスクロール位置）。
  // 「戻る」で月次の状態をそのまま復元するために保持する。
  const detailReturn = ref(null);
  const jumpToDetail = (params = {}, scrollY = 0) => {
    detailReturn.value = { month: selectedMonth.value, scrollY };
    openDetail(params);
  };
  const backToMonthly = () => {
    const target = detailReturn.value;
    if (target?.month) selectedMonth.value = target.month;
    activeTab.value = "monthly";
    return target ? target.scrollY : null;
  };

  // 「いつも」の姿（差を見るための基準）。窓は当月を除く直近12か月
  // （フィルターの影響を受けないよう月次集計は生明細から作り直す）。
  const baselineProfile = computed(() =>
    buildBaselineProfile(cashFlowRaw.value, aggregateByMonth(cashFlowRaw.value)),
  );

  // 月次タブの数字は、フィルターではなく「選んだ月」の実額で固定する。
  const monthRows = computed(() =>
    selectedMonth.value
      ? cashFlowRaw.value.filter((row) => String(row?.date ?? "").slice(0, 7) === selectedMonth.value)
      : [],
  );
  const monthTotals = computed(() => {
    const row = aggregateByMonth(monthRows.value)[0];
    return {
      income: row?.income ?? 0,
      expense: row?.expense ?? 0,
      net: row?.net ?? 0,
      fixed: row?.fixed ?? 0,
      variable: row?.variable ?? 0,
      special: row?.special ?? 0,
    };
  });
  const monthFaces = computed(() =>
    selectedMonth.value
      ? buildMonthFaces(cashFlowRaw.value, selectedMonth.value, baselineProfile.value)
      : { incomeFaces: [], fixedFaces: [], variableFaces: [], specialFaces: [] },
  );
  const isCurrentMonth = computed(() => {
    if (!selectedMonth.value) return false;
    const now = new Date();
    return selectedMonth.value === `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });

  const kpis = computed(() => getKPIs(filteredCashFlow.value));
  const monthlyData = computed(() => aggregateByMonth(hasActiveFilters.value ? filteredCashFlow.value : cashFlowRaw.value, { includeNet: !hasActiveFilters.value }));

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
    monthTotals,
    monthFaces,
    isCurrentMonth,
    canGoPrevMonth,
    canGoNextMonth,
    goPrevMonth,
    goNextMonth,
    monthlyConclusion,
    baselineProfile,
    openDetail,
    detailReturn,
    jumpToDetail,
    backToMonthly,
  };
}

import { watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { buildCashFlowPath, parseCashFlowPath, pathAndQueryOf, PL_SECTIONS } from "./cashFlowRoute";

// Bind the page state to its URL, including deep links and browser history.
export function useCashFlowRouteState({
  activeTab,
  selectedMonth,
  selectedYear,
  plOpenSection,
  monthFilter,
  typeFilter,
  largeCategoryFilter,
  smallCategoryFilter,
  searchFilter,
  includeTransfers,
  sortKey,
  sortOrder,
}) {
  const route = useRoute();
  const router = useRouter();

  // 「月次に戻る」は、明細で見ている月の月次 URL へ進む。
  // アコーディオンの開閉状態も引き継ぎ、同じ見た目に戻れるようにする。
  const backToMonthly = () => {
    const month = monthFilter.value || selectedMonth.value;
    const path = buildCashFlowPath({ tab: "monthly", month, open: plOpenSection.value });
    router.push({ path, hash: route.hash });
  };

  // 「年次に戻る」は、明細で見ている年の年次 URL へ進む。
  const backToYearly = () => {
    const path = buildCashFlowPath({
      tab: "yearly",
      year: monthFilter.value || selectedYear.value,
      open: plOpenSection.value,
    });
    router.push({ path, hash: route.hash });
  };

  // P/L のアコーディオンでカテゴリを押したときの遷移。選んだ月と
  // そのカテゴリ（大/小）で絞った明細 URL へ履歴を積んで進む
  // （状態は URL から復元される。ブラウザの戻るで月次へ戻れる）。
  // 明細 URL にも開いていた区分（/open/<区分>）を引き継ぎ、「月次に戻る」
  // でも同じアコーディオンが開いた状態に戻れるようにする。
  // ラベルは集計側の「大カテゴリ/小カテゴリ」表記で、小が無い場合は大だけ。
  const jumpToCategoryDetail = ({ section = "", label = "", period = "" } = {}) => {
    const [largeCategory = "", ...rest] = String(label ?? "").split("/");
    const open = PL_SECTIONS.includes(section) ? section : "";
    if (open) {
      plOpenSection.value = open;
    }
    const path = buildCashFlowPath({
      tab: "detail",
      month: period || selectedMonth.value,
      filters: {
        type: "",
        large: largeCategory,
        small: rest.join("/"),
        search: "",
        includeTransfers: includeTransfers.value,
      },
      // 飛んだ先では、知りたい情報（金額の大きい支出）が上に来る並びにする。
      // 支出はマイナスなので、金額の昇順＝大きい支出が先頭に来る。
      sortKey: "amount",
      sortOrder: "asc",
      open,
    });
    if (path !== pathAndQueryOf(route.fullPath)) {
      router.push({ path, hash: route.hash });
    }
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
    if (parsed.tab === "yearly" && parsed.year) {
      selectedYear.value = parsed.year;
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
      year: activeTab.value === "yearly" ? selectedYear.value : "",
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
    router.replace({ path: target, hash: route.hash });
  };
  watch(
    [
      activeTab,
      selectedMonth,
      selectedYear,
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

  return { backToMonthly, backToYearly, jumpToCategoryDetail };
}

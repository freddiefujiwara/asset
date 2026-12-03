import { computed, onMounted } from "vue";
import { usePortfolioData } from "@/composables/usePortfolioData";
import { hasFamilyConfig } from "@/domain/familyConfig";
import { buildSideFireInputs } from "@/domain/sideFire";

/**
 * サイドFIRE予測の前提（inputs）を実績データから組み立てる共通処理。
 * 妻の給与・ローン・学費は直近12か月の明細から出すため全期間データが
 * 必要で、源泉徴収（income）もあわせて取得する。
 */
export function useSideFireInputs() {
  const { data, loading, error, store } = usePortfolioData();

  onMounted(() => {
    store.ensureFullData();
    store.fetchIncome();
  });

  const inputs = computed(() =>
    data.value && store.income && hasFamilyConfig()
      ? buildSideFireInputs({
          portfolio: data.value,
          incomeRows: store.income,
          cashFlow: data.value.cashFlow ?? [],
        })
      : null,
  );

  return { data, loading, error, store, inputs };
}

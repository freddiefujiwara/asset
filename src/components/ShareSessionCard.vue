<script setup>
import { computed, ref } from "vue";
import { usePortfolioStore } from "@/stores/portfolio";
import {
  buildShareUrl,
  formatShareExpiry,
  formatShareRemaining,
  shareSecondsLeft,
} from "@/domain/share";

const portfolioStore = usePortfolioStore();

const busy = ref(false);
const errorMessage = ref("");
const copied = ref(false);

const shareUrl = computed(() => {
  /* v8 ignore next -- only read while issuedShare is shown */
  if (!portfolioStore.issuedShare) {
    return "";
  }
  const base = `${window.location.origin}${import.meta.env.BASE_URL}balance-sheet`;
  return buildShareUrl(base, portfolioStore.issuedShare.token);
});

const remainingLabel = computed(() => {
  /* v8 ignore next -- only read while issuedShare is shown */
  if (!portfolioStore.issuedShare) {
    return "";
  }
  return formatShareRemaining(
    shareSecondsLeft(portfolioStore.issuedShare.expiresAt, Date.now()),
  );
});

const expiryLabel = computed(() => {
  /* v8 ignore next -- only read while issuedShare is shown */
  if (!portfolioStore.issuedShare) {
    return "";
  }
  return formatShareExpiry(portfolioStore.issuedShare.expiresAt);
});

const issue = async () => {
  busy.value = true;
  errorMessage.value = "";
  copyFailed.value = false;
  copied.value = false;
  try {
    await portfolioStore.issueShare();
  } catch (error) {
    errorMessage.value = error?.message ?? "発行に失敗しました";
  } finally {
    busy.value = false;
  }
};

const revoke = async () => {
  busy.value = true;
  errorMessage.value = "";
  copyFailed.value = false;
  try {
    await portfolioStore.revokeShare();
    copied.value = false;
  } catch (error) {
    errorMessage.value = error?.message ?? "無効化に失敗しました";
  } finally {
    busy.value = false;
  }
};

const shareCopyInput = ref(null);
const copyFailed = ref(false);
const copyUrl = async () => {
  const url = shareUrl.value;
  /* v8 ignore next -- copy button only exists while a share URL is shown */
  if (!url) return;
  let success = false;
  try {
    await navigator.clipboard.writeText(url);
    success = true;
  } catch {
    shareCopyInput.value?.focus();
    shareCopyInput.value?.select();
    try { success = !!shareCopyInput.value && document.execCommand("copy") === true; } catch { /* manual copy */ }
  }
  if (shareUrl.value !== url) return;
  copied.value = success;
  copyFailed.value = !success;
};
</script>

<template>
  <section class="chart-card share-card">
    <h3 class="section-title">一時アクセスリンク</h3>
    <p class="meta">
      ログイン不要で1か月間データを閲覧できるURLを発行します。新しいURLを発行すると、前のURLは無効になります。この画面を閉じると発行したURLは再表示できません。
    </p>
    <p v-if="errorMessage" class="error">{{ errorMessage }}</p>
    <p v-if="copyFailed" class="error" role="status">コピーできませんでした。URLを長押ししてコピーしてください。</p>
    <template v-if="portfolioStore.issuedShare">
      <p class="meta">
        {{ remainingLabel }}<span v-if="expiryLabel">（{{ expiryLabel }} まで有効）</span>
      </p>
      <input ref="shareCopyInput" class="share-url" type="text" readonly aria-label="一時アクセスURL" :value="shareUrl">
      <div class="share-actions">
        <button class="theme-toggle" type="button" :disabled="busy" @click="copyUrl">
          {{ copied ? "コピーしました" : "URLをコピー" }}
        </button>
        <button class="theme-toggle" type="button" :disabled="busy" @click="issue">
          新しいURLを発行し直す
        </button>
        <button class="theme-toggle" type="button" :disabled="busy" @click="revoke">
          今すぐ無効化する
        </button>
      </div>
    </template>
    <div v-else class="share-actions">
      <button class="theme-toggle" type="button" :disabled="busy" @click="issue">
        {{ busy ? "発行中…" : "1か月間有効な閲覧用URLを発行" }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.share-card {
  margin-top: 16px;
}

.share-url {
  width: 100%;
  font-size: 16px;
  color: var(--text);
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 8px 10px;
}

.share-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}
</style>

<script setup>
import { onBeforeUnmount, onMounted } from "vue";
import { RouterLink, RouterView } from "vue-router";
import { useAppShellViewModel } from "@/features/app/useAppShellViewModel";
import { useUiStore } from "@/stores/ui";
import { registerWebMcpTools, withPrivacyGuard, withSessionGuard } from "@/webmcp";
import { getCurrentSessionKey } from "@/stores/portfolio";
import { createAssetWebMcpTools } from "@/webmcpTools";
import { createAssetWebMcpWriteTools } from "@/webmcpWriteTools";

const {
  portfolioStore,
  privacyLabel,
  hasGoogleClientId,
  gateErrorMessage,
  initialLoading,
  showLoginGate,
  showShareExpired,
  shareExpiresLabel,
  isFireEnabled,
  googleScriptError,
  googleButtonRoot,
  idToken,
  updateAvailable,
  applyAppUpdate,
  togglePrivacy,
  toggleTheme,
  refreshData,
  logout,
} = useAppShellViewModel();

// WebMCP: expose the read tools and the owner-only share-link write
// tools to AI agents in the browser (no-op where the browser has no
// modelContext). Both go through the same guards.
let webMcpController = null;
onMounted(() => {
  const uiStore = useUiStore();
  webMcpController = registerWebMcpTools(
    withSessionGuard(
      withPrivacyGuard(
        [...createAssetWebMcpTools(portfolioStore), ...createAssetWebMcpWriteTools(portfolioStore)],
        () => uiStore.privacyMode && !uiStore.privacySuspended,
      ),
      getCurrentSessionKey,
      { isExpired: () => portfolioStore.isSessionExpired() },
    ),
  );
});
onBeforeUnmount(() => {
  webMcpController?.abort();
});
</script>

<template>
  <div class="layout">
    <div v-if="updateAvailable" class="update-bar" role="status">
      <span>新しい版があります</span>
      <button type="button" class="update-bar-button" @click="applyAppUpdate">更新</button>
    </div>
    <header class="header">
      <h1>資産可視化</h1>
      <div class="header-actions">
        <nav class="nav" aria-label="Primary">
          <RouterLink to="/balance-sheet">バランスシート</RouterLink>
          <RouterLink to="/cash-flow">キャッシュフロー</RouterLink>
          <RouterLink v-if="isFireEnabled" to="/fire">FIRE</RouterLink>
          <span v-else class="is-disabled" title="APIから正常にデータを取得した後に利用可能です">
            FIRE
          </span>
        </nav>
        <div class="header-buttons">
          <button
            v-if="portfolioStore.data"
            class="theme-toggle"
            type="button"
            :disabled="portfolioStore.loading"
            @click="refreshData"
          >
            {{ portfolioStore.loading ? "更新中…" : "更新" }}
          </button>
          <button v-if="!portfolioStore.shareMode" class="theme-toggle" type="button" @click="togglePrivacy">
            {{ privacyLabel }}
          </button>
          <button class="icon-button" type="button" title="テーマ切り替え" @click="toggleTheme">
            ◐
          </button>
          <button v-if="idToken" class="icon-button" type="button" title="サインアウト" @click="logout">
            ⎋
          </button>
        </div>
      </div>
    </header>
    <main>
      <section v-if="initialLoading" class="table-wrap auth-gate" aria-busy="true">
        <div class="spinner" aria-hidden="true"></div>
        <p class="meta">読み込んでいます…</p>
      </section>
      <section v-else-if="showLoginGate" class="table-wrap auth-gate">
        <h2 class="section-title">Googleログインが必要です</h2>
        <p class="meta">許可されたアカウントでサインインしてください。</p>
        <p v-if="gateErrorMessage" class="error">{{ gateErrorMessage }}</p>
        <p v-if="googleScriptError" class="error">
          Googleログインスクリプトの読み込みに失敗しました。広告ブロック等を解除して再読み込みしてください。
        </p>
        <div ref="googleButtonRoot" class="google-login-button"></div>
        <p v-if="!hasGoogleClientId" class="error">
          VITE_GOOGLE_CLIENT_ID が未設定です。
        </p>
      </section>
      <section v-else-if="showShareExpired" class="table-wrap auth-gate">
        <h2 class="section-title">リンクの有効期限が切れています</h2>
        <p class="meta">この一時アクセスリンクは無効か、期限切れです。発行者に新しいリンクを依頼してください。</p>
      </section>
      <template v-else>
        <p v-if="portfolioStore.shareMode" class="meta">
          一時リンクで表示中です<template v-if="shareExpiresLabel">（{{ shareExpiresLabel }} まで有効）</template>
        </p>
        <RouterView />
      </template>
    </main>
  </div>
</template>

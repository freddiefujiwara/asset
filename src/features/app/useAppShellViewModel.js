import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import {
  SESSION_TOKEN_STORAGE_KEY,
  usePortfolioStore,
} from "@/stores/portfolio";
import { useUiStore } from "@/stores/ui";
import { formatShareExpiry } from "@/domain/share";
import { buildReloadUrl, detectNewVersion } from "@/lib/versionCheck";

const THEME_STORAGE_KEY = "asset-theme";
const LEGACY_ID_TOKEN_STORAGE_KEY = "asset-google-id-token";

// Unified sign-in gate messages (same wording across all the apps).
// The raw API error is categorized here so internal "AUTH ..." strings
// never reach the screen.
const LOGIN_FAILED_MESSAGE = "ログインに失敗しました。もう一度お試しください。";
const ACCOUNT_NOT_ALLOWED_MESSAGE = "このアカウントでは利用できません。";
const SESSION_EXPIRED_MESSAGE = "ログインの有効期限が切れました。再度ログインしてください。";

// The API reports an expired owner session as "AUTH 401: session
// expired or invalid" (the share variant reads "share session expired
// or invalid" and lands on the share-expired screen instead).
const isSessionExpiredError = (error) => error.includes(": session expired or invalid");
// A Google account that is not the owner is rejected by the API as
// "AUTH 403: forbidden email".
const isAccountNotAllowedError = (error) => error.includes("forbidden");

/**
 * Manage app shell state for auth, theme, and privacy.
 * The idToken ref holds the 30-day owner session token exchanged at
 * sign-in (not the 1-hour Google ID token, which is never stored).
 */
export function useAppShellViewModel() {
  const theme = ref("dark");
  const idToken = ref("");
  const googleReady = ref(false);
  const googleScriptError = ref(false);
  const googleButtonRoot = ref(null);
  const sessionExpiredNotice = ref(false);

  const portfolioStore = usePortfolioStore();
  const uiStore = useUiStore();

  const isDark = computed(() => theme.value === "dark");
  const privacyLabel = computed(() => (uiStore.privacyMode ? "金額表示" : "金額モザイク"));
  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || "";
  const hasGoogleClientId = computed(() => Boolean(googleClientId));
  const authError = computed(() => portfolioStore.error.startsWith("AUTH "));
  /**
   * The single sign-in gate error line, mapped from the raw API error.
   * An expired saved session keeps its message even after the
   * automatic logout refetch replaces the store error with a generic
   * one.
   */
  const gateErrorMessage = computed(() => {
    if (sessionExpiredNotice.value) return SESSION_EXPIRED_MESSAGE;
    const error = portfolioStore.error;
    if (!error.startsWith("AUTH ")) return "";
    if (isSessionExpiredError(error)) return SESSION_EXPIRED_MESSAGE;
    if (isAccountNotAllowedError(error)) return ACCOUNT_NOT_ALLOWED_MESSAGE;
    return LOGIN_FAILED_MESSAGE;
  });
  const hasData = computed(() => Boolean(portfolioStore.data));
  const initialLoading = computed(() => portfolioStore.loading && !hasData.value);
  const showLoginGate = computed(() => !initialLoading.value && !idToken.value && !portfolioStore.shareMode && (portfolioStore.source !== "live" || !hasData.value));
  const showShareExpired = computed(() => portfolioStore.shareMode && !initialLoading.value && !hasData.value);
  const shareExpiresLabel = computed(() => formatShareExpiry(portfolioStore.shareExpiresAt));
  const isFireEnabled = computed(() => {
    return Boolean(idToken.value) && portfolioStore.source === "live" && !portfolioStore.rawResponse?.error;
  });

  /**
   * Apply theme to document root.
   */
  const applyTheme = (nextTheme) => {
    document.documentElement.setAttribute("data-theme", nextTheme);
  };

  /**
   * Toggle between dark and light theme.
   */
  const toggleTheme = () => {
    theme.value = isDark.value ? "light" : "dark";
  };

  /**
   * Toggle privacy mode in UI store.
   */
  const togglePrivacy = () => {
    uiStore.togglePrivacy();
  };

  /**
   * Read the owner session token from local storage, dropping any
   * legacy stored Google ID token left by the old scheme.
   */
  const readSavedToken = () => {
    localStorage.removeItem(LEGACY_ID_TOKEN_STORAGE_KEY);
    idToken.value = localStorage.getItem(SESSION_TOKEN_STORAGE_KEY) || "";
  };

  /**
   * Clear portfolio state before refetch.
   */
  const clearPortfolioState = () => {
    portfolioStore.data = null;
    portfolioStore.error = "";
    portfolioStore.source = "";
  };

  /**
   * Refetch the portfolio data at the current scope (the header's
   * refresh button). The store keeps the loaded scope, so a screen
   * that upgraded to the full history stays on it.
   */
  const refreshData = () => {
    portfolioStore.fetchPortfolio();
  };

  /**
   * Log out (revoking the owner session) and refresh data without it.
   */
  const logout = () => {
    portfolioStore.revokeSession();
    idToken.value = "";
    clearPortfolioState();
    portfolioStore.fetchPortfolio();
  };

  /**
   * Exchange the Google credential for a 30-day owner session, then
   * fetch live data with it.
   */
  const handleGoogleCredential = async (response) => {
    const credential = response?.credential;
    if (!credential) return;
    sessionExpiredNotice.value = false;
    const sessionToken = await portfolioStore.exchangeSession(credential);
    if (!sessionToken) return;
    idToken.value = sessionToken;
    portfolioStore.fetchPortfolio();
  };

  /**
   * Render Google sign-in button.
   */
  const renderGoogleButton = () => {
    if (!googleReady.value || !googleButtonRoot.value) return;
    if (!googleClientId || !window.google?.accounts?.id) return;

    googleButtonRoot.value.innerHTML = "";
    window.google.accounts.id.initialize({ client_id: googleClientId, callback: handleGoogleCredential });
    window.google.accounts.id.renderButton(googleButtonRoot.value, {
      theme: "outline",
      size: "large",
      text: "signin_with",
      shape: "pill",
    });
  };

  /**
   * Load Google login script once.
   */
  const loadGoogleScript = () => {
    if (window.google?.accounts?.id) {
      googleReady.value = true;
      return;
    }

    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = () => {
      googleReady.value = true;
    };
    script.onerror = () => {
      googleScriptError.value = true;
    };
    document.head.appendChild(script);
  };

  // 新しい版が配信されていたら知らせる（reader と同じ仕組み）。
  // ホーム画面に追加したアプリでは開いた時点の JS が保持され続ける
  // ため、起動時と前面復帰のときに、間隔を空けて配信中の HTML と
  // 見比べる（lib/versionCheck）。
  const updateAvailable = ref(false);
  let lastVersionCheckAt = 0;
  const VERSION_CHECK_INTERVAL_MS = 5 * 60_000;
  const maybeCheckForNewVersion = async () => {
    if (updateAvailable.value) return;
    const now = Date.now();
    if (now - lastVersionCheckAt < VERSION_CHECK_INTERVAL_MS) return;
    lastVersionCheckAt = now;
    if (await detectNewVersion()) updateAvailable.value = true;
  };
  // その場で最新版へ読み直す。クエリに時刻を付けて遷移し、
  // キャッシュに残った古い HTML を確実に避ける（ハッシュは保たれる
  // ため、一時アクセスリンクの共有トークンもそのまま引き継がれる）。
  const applyAppUpdate = () => {
    window.location.replace(buildReloadUrl());
  };
  // ログインや一時アクセスリンクの期限（保存してあるもの）が来たら、
  // 表示中のデータを捨てて、ログイン画面（期限切れの案内つき）か
  // 「期限切れ」の画面に切り替える（AIエージェント用の WebMCP ツールも
  // 同じ期限で答えなくなる）。スリープ中はタイマーが遅れるので、
  // 前面復帰のときにも確かめる。
  const MAX_TIMER_MS = 2_147_483_647;
  let expiryTimer = null;
  const scheduleExpiry = () => {
    clearTimeout(expiryTimer);
    expiryTimer = null;
    if (portfolioStore.expireIfPast()) return;
    const expiresMs = Date.parse(portfolioStore.currentExpiresAt());
    if (Number.isNaN(expiresMs)) return;
    expiryTimer = setTimeout(scheduleExpiry, Math.min(expiresMs - Date.now(), MAX_TIMER_MS));
  };
  const onVisibilityChange = () => {
    if (document.visibilityState === "visible") {
      maybeCheckForNewVersion();
      portfolioStore.expireIfPast();
    }
  };

  onMounted(() => {
    maybeCheckForNewVersion();
    document.addEventListener("visibilitychange", onVisibilityChange);

    const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
    if (savedTheme === "light" || savedTheme === "dark") {
      theme.value = savedTheme;
    }

    readSavedToken();
    loadGoogleScript();

    if (!portfolioStore.data && !portfolioStore.error) {
      portfolioStore.fetchPortfolio();
    }

    applyTheme(theme.value);
    document.documentElement.setAttribute("data-private", uiStore.privacyMode ? "on" : "off");
  });

  onUnmounted(() => {
    document.removeEventListener("visibilitychange", onVisibilityChange);
    clearTimeout(expiryTimer);
  });

  // sessionEpoch moves on every sign-in, sign-out and expiry, which is
  // when the owner session's saved expiry changes.
  watch(
    () => [portfolioStore.shareMode, portfolioStore.shareExpiresAt, portfolioStore.hasSession, portfolioStore.sessionEpoch],
    scheduleExpiry,
    { immediate: true },
  );

  watch(theme, (nextTheme) => {
    localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    applyTheme(nextTheme);
  });

  watch(
    () => portfolioStore.error,
    (newError) => {
      if (newError.startsWith("AUTH ") && idToken.value) {
        if (isSessionExpiredError(newError)) {
          sessionExpiredNotice.value = true;
        }
        logout();
      }
    },
  );

  // Share-mode viewers see the numbers: suspend privacy masking while active.
  watch(
    () => portfolioStore.shareMode,
    (shareMode) => {
      uiStore.setPrivacySuspended(shareMode);
    },
    { immediate: true },
  );

  watch(
    () => [googleReady.value, showLoginGate.value],
    async () => {
      await nextTick();
      if (showLoginGate.value) renderGoogleButton();
    },
    { immediate: true },
  );

  return {
    portfolioStore,
    privacyLabel,
    hasGoogleClientId,
    authError,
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
  };
}

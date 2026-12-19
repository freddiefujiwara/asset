import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { mount } from "@vue/test-utils";
import { createRouter, createMemoryHistory } from "vue-router";
import { defineComponent, reactive, nextTick } from "vue";
import App from "@/App.vue";

let portfolioStore;
let uiStore;
let fetchPortfolioMock;

vi.mock("@/stores/portfolio", () => ({
  SESSION_TOKEN_STORAGE_KEY: "asset-session-token",
  getCurrentSessionKey: () => localStorage.getItem("asset-session-token") || "",
  usePortfolioStore: () => portfolioStore,
}));

vi.mock("@/stores/ui", () => ({
  useUiStore: () => uiStore,
}));

function makeRouter(initialPath = "/") {
  const Dummy = (name) => defineComponent({ template: `<div>${name}</div>` });
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", redirect: "/balance-sheet" },
      { path: "/balance-sheet", component: Dummy("balance-sheet-view") },
      { path: "/holdings", redirect: "/balance-sheet" },
      { path: "/cash-flow", component: Dummy("cash-flow-view") },
      { path: "/fire", component: Dummy("fire-view") },
    ],
  });
  router.push(initialPath);
  return router;
}

describe("App cross-screen integration", () => {
  beforeEach(() => {
    fetchPortfolioMock = vi.fn();
    portfolioStore = reactive({
      data: null,
      loading: false,
      error: "",
      source: "",
      shareMode: false,
      shareExpiresAt: "",
      fetchPortfolio: fetchPortfolioMock,
      revokeSession: vi.fn(() => {
        localStorage.removeItem("asset-session-token");
      }),
      hasSession: false,
      sessionEpoch: 0,
      // The owner session's saved expiry (the real store keeps it in
      // localStorage beside the token).
      sessionExpiresAt: "",
      currentExpiresAt: vi.fn(() =>
        localStorage.getItem("asset-session-token")
          ? portfolioStore.sessionExpiresAt
          : portfolioStore.shareMode
            ? portfolioStore.shareExpiresAt
            : "",
      ),
      isSessionExpired: vi.fn(() => Date.parse(portfolioStore.currentExpiresAt()) <= Date.now()),
      // Same contract as the real store: an expired owner session is
      // ended like an API refusal; an expired share link drops the data.
      expireIfPast: vi.fn(() => {
        if (!portfolioStore.isSessionExpired()) return false;
        if (localStorage.getItem("asset-session-token")) {
          localStorage.removeItem("asset-session-token");
          portfolioStore.sessionExpiresAt = "";
          portfolioStore.data = null;
          portfolioStore.error = "AUTH 401: session expired or invalid";
          return true;
        }
        portfolioStore.data = null;
        return true;
      }),
    });

    uiStore = reactive({
      privacyMode: false,
      togglePrivacy: vi.fn(),
      setPrivacySuspended: vi.fn(),
    });

    localStorage.clear();
  });

  it("shows login gate when token is missing and live data is unavailable", async () => {
    const router = makeRouter("/balance-sheet");
    await router.isReady();

    const wrapper = mount(App, {
      global: {
        plugins: [router],
      },
    });

    expect(wrapper.text()).toContain("Googleログインが必要です");
    expect(wrapper.text()).not.toContain("balance-sheet-view");
  });

  it("renders route content when token exists", async () => {
    localStorage.setItem("asset-session-token", "dummy-token");

    const router = makeRouter("/cash-flow");
    await router.isReady();

    const wrapper = mount(App, {
      global: {
        plugins: [router],
      },
    });

    await nextTick();
    await nextTick();

    expect(wrapper.text()).toContain("cash-flow-view");
    expect(wrapper.text()).not.toContain("Googleログインが必要です");
  });

  it("logs out and refetches when auth error occurs with existing token", async () => {
    localStorage.setItem("asset-session-token", "dummy-token");
    const removeSpy = vi.spyOn(Storage.prototype, "removeItem");

    const router = makeRouter("/fire");
    await router.isReady();

    mount(App, {
      global: {
        plugins: [router],
      },
    });

    expect(fetchPortfolioMock).toHaveBeenCalledTimes(1);

    portfolioStore.error = "AUTH 401";
    await nextTick();
    await nextTick();

    expect(removeSpy).toHaveBeenCalledWith("asset-session-token");
    expect(fetchPortfolioMock).toHaveBeenCalledTimes(2);

    removeSpy.mockRestore();
  });

  it("renders share content with the share banner and no login gate", async () => {
    // Before the link's expiry (after it, the expired notice shows).
    vi.useFakeTimers({ now: new Date(2026, 11, 1), toFake: ["Date"] });
    onTestFinished(() => vi.useRealTimers());
    portfolioStore.shareMode = true;
    portfolioStore.data = { totals: {} };
    portfolioStore.source = "live";
    portfolioStore.shareExpiresAt = new Date(2026, 11, 2, 7, 53).toISOString();

    const router = makeRouter("/balance-sheet");
    await router.isReady();

    const wrapper = mount(App, {
      global: {
        plugins: [router],
      },
    });

    await nextTick();

    expect(wrapper.text()).toContain("balance-sheet-view");
    expect(wrapper.text()).toContain("一時リンクで表示中です（20261202 07:53 まで有効）");
    expect(wrapper.text()).not.toContain("Googleログインが必要です");
    expect(uiStore.setPrivacySuspended).toHaveBeenCalledWith(true);
  });

  it("shows the expired share state instead of the login gate", async () => {
    portfolioStore.shareMode = true;
    portfolioStore.error = "AUTH 401: share session expired or invalid";

    const router = makeRouter("/balance-sheet");
    await router.isReady();

    const wrapper = mount(App, {
      global: {
        plugins: [router],
      },
    });

    await nextTick();

    expect(wrapper.text()).toContain("リンクの有効期限が切れています");
    expect(wrapper.text()).toContain("この一時アクセスリンクは無効か、期限切れです。発行者に新しいリンクを依頼してください。");
    expect(wrapper.text()).not.toContain("Googleログインが必要です");
    expect(wrapper.text()).not.toContain("balance-sheet-view");
  });
  it("registers the WebMCP tools on mount and unregisters them on unmount", async () => {
    const router = makeRouter("/balance-sheet");
    await router.isReady();
    const registerTool = vi.fn();
    document.modelContext = { registerTool };
    try {
      const wrapper = mount(App, { global: { plugins: [router] } });
      expect(registerTool.mock.calls.map(([tool]) => tool.name)).toEqual([
        "get_balance_sheet",
        "list_holdings",
        "get_monthly_cash_flow",
        "list_transactions",
        "issue_share_link",
        "revoke_share_link",
      ]);
      const { signal } = registerTool.mock.calls[0][1];
      expect(signal.aborted).toBe(false);
      wrapper.unmount();
      expect(signal.aborted).toBe(true);
    } finally {
      delete document.modelContext;
    }
  });
  it("switches a share viewer to the expired notice when the link's expiry passes", async () => {
    vi.useFakeTimers({ now: new Date(2026, 5, 1, 9, 0) });
    try {
      portfolioStore.shareMode = true;
      portfolioStore.data = { totals: {} };
      portfolioStore.source = "live";
      portfolioStore.shareExpiresAt = new Date(2026, 5, 1, 9, 30).toISOString();
      const router = makeRouter("/balance-sheet");
      await router.isReady();
      const wrapper = mount(App, { global: { plugins: [router] } });
      await nextTick();
      expect(wrapper.text()).toContain("balance-sheet-view");

      await vi.advanceTimersByTimeAsync(29 * 60_000);
      expect(wrapper.text()).toContain("balance-sheet-view");

      await vi.advanceTimersByTimeAsync(60_000);
      expect(wrapper.text()).toContain("リンクの有効期限が切れています");
      expect(wrapper.text()).not.toContain("balance-sheet-view");
      wrapper.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it("checks the share expiry again when the page comes back to the front", async () => {
    vi.useFakeTimers({ now: new Date(2026, 5, 1, 9, 0) });
    try {
      portfolioStore.shareMode = true;
      portfolioStore.data = { totals: {} };
      portfolioStore.source = "live";
      portfolioStore.shareExpiresAt = new Date(2026, 5, 1, 9, 30).toISOString();
      const router = makeRouter("/balance-sheet");
      await router.isReady();
      const wrapper = mount(App, { global: { plugins: [router] } });
      await nextTick();

      // A sleeping phone delays timers: only the clock moves on.
      vi.setSystemTime(new Date(2026, 5, 1, 10, 0));
      document.dispatchEvent(new Event("visibilitychange"));
      await nextTick();
      expect(wrapper.text()).toContain("リンクの有効期限が切れています");
      wrapper.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it("returns an owner to the sign-in gate with the expired message when the saved expiry passes", async () => {
    vi.useFakeTimers({ now: new Date(2026, 5, 1, 9, 0) });
    try {
      localStorage.setItem("asset-session-token", "dummy-token");
      portfolioStore.sessionExpiresAt = new Date(2026, 5, 1, 9, 30).toISOString();
      portfolioStore.data = { totals: {} };
      portfolioStore.source = "live";
      const router = makeRouter("/balance-sheet");
      await router.isReady();
      const wrapper = mount(App, { global: { plugins: [router] } });
      await nextTick();
      expect(wrapper.text()).toContain("balance-sheet-view");

      await vi.advanceTimersByTimeAsync(31 * 60_000);
      await nextTick();
      expect(wrapper.text()).toContain("Googleログインが必要です");
      expect(wrapper.text()).toContain("ログインの有効期限が切れました。再度ログインしてください。");
      expect(wrapper.text()).not.toContain("balance-sheet-view");
      wrapper.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows nothing new for a share link whose expiry is unknown or already passed at open", async () => {
    portfolioStore.shareMode = true;
    portfolioStore.data = { totals: {} };
    portfolioStore.source = "live";
    portfolioStore.shareExpiresAt = "";
    const router = makeRouter("/balance-sheet");
    await router.isReady();
    const wrapper = mount(App, { global: { plugins: [router] } });
    await nextTick();
    expect(wrapper.text()).toContain("balance-sheet-view");

    portfolioStore.shareExpiresAt = new Date(2000, 0, 1).toISOString();
    await nextTick();
    await nextTick();
    expect(wrapper.text()).toContain("リンクの有効期限が切れています");
    wrapper.unmount();
  });
});

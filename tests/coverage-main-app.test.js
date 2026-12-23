import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import App from "@/App.vue";
import { normalizePortfolio } from "@/domain/normalize";
import sampleApi from "@/mocks/sampleApi.json";
import { usePortfolioStore } from "@/stores/portfolio";
import { useUiStore } from "@/stores/ui";

describe("main", () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    document.body.innerHTML = '<div id="app"></div>';
    window.history.replaceState(null, "", "/asset/balance-sheet");
    delete window.google;
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    globalThis.ResizeObserver = class {
      observe() {}
      disconnect() {}
    };
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    document.body.innerHTML = "";
    document.querySelectorAll('script[src="https://accounts.google.com/gsi/client"]').forEach((el) => el.remove());
  });
  it("mounts without staging banner", async () => {
    vi.stubEnv("VITE_STAGING", "");
    await import("@/main.js");
    expect(document.getElementById("app").textContent).toContain("資産可視化");
    expect(document.body.textContent).not.toContain("STAGING｜");
  });
  it("mounts with staging banner and exercises scrollBehavior", async () => {
    vi.stubEnv("VITE_STAGING", "1");
    window.history.replaceState(null, "", "/asset/cash-flow");
    await import("@/main.js");
    expect(document.body.textContent).toContain("STAGING｜");
    expect(document.getElementById("app").textContent).toContain("資産可視化");
  });
});

function setupApp({ token = "", shareMode = false, data = true, source = "live", loading = false, error = "" } = {}) {
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = usePortfolioStore();
  store.data = data ? normalizePortfolio(sampleApi) : null;
  store.rawResponse = sampleApi;
  store.source = source;
  store.shareMode = shareMode;
  store.loading = loading;
  store.error = error;
  store.fetchPortfolio = vi.fn();
  store.revokeSession = vi.fn();
  if (token) localStorage.setItem("asset-session-token", token);
  const Dummy = defineComponent({ setup: () => () => h("div", "view") });
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/balance-sheet", component: Dummy },
      { path: "/cash-flow", component: Dummy },
      { path: "/fire", component: Dummy },
    ],
  });
  router.push("/balance-sheet");
  return { pinia, store, router };
}

describe("App shell header / gates", () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.modelContext;
    delete window.google;
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete document.modelContext;
    document.querySelectorAll('script[src="https://accounts.google.com/gsi/client"]').forEach((el) => el.remove());
  });

  it("owner session: refresh, privacy, theme, logout, fire link", async () => {
    const { pinia, store, router } = setupApp({ token: "dummy" });
    await router.isReady();
    const w = mount(App, { global: { plugins: [pinia, router] } });
    await nextTick();
    expect(w.text()).toContain("view");
    const buttons = w.findAll("button");
    const byText = (t) => buttons.find((b) => b.text().includes(t));
    await byText("更新").trigger("click");
    expect(store.fetchPortfolio).toHaveBeenCalled();
    await byText("モザイク").trigger("click");
    expect(useUiStore().privacyMode).toBe(true);
    await w.find('button[title="テーマ切り替え"]').trigger("click");
    await w.find('button[title="テーマ切り替え"]').trigger("click");
    expect(w.find('a[href="/fire"]').exists()).toBe(true);
    await w.find('button[title="サインアウト"]').trigger("click");
    expect(store.revokeSession).toHaveBeenCalled();
    w.unmount();
  });

  it("loading refresh label and disabled fire", async () => {
    const { pinia, router } = setupApp({ loading: true });
    await router.isReady();
    const w = mount(App, { global: { plugins: [pinia, router] } });
    await nextTick();
    expect(w.text()).toContain("更新中…");
    expect(w.find(".nav .is-disabled").exists()).toBe(true);
    w.unmount();
  });

  it("initial loading gate", async () => {
    const { pinia, router } = setupApp({ data: false, loading: true, source: "" });
    await router.isReady();
    const w = mount(App, { global: { plugins: [pinia, router] } });
    expect(w.text()).toContain("読み込んでいます");
    w.unmount();
  });

  it("login gate with google script error", async () => {
    const { pinia, router } = setupApp({ data: false, source: "" });
    await router.isReady();
    const w = mount(App, { global: { plugins: [pinia, router] } });
    await nextTick();
    expect(w.text()).toContain("Googleログインが必要です");
    const script = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    expect(script).not.toBeNull();
    script.onerror();
    await nextTick();
    expect(w.text()).toContain("Googleログインスクリプトの読み込みに失敗しました");
    w.unmount();
  });

  it("share mode banner without expiry label", async () => {
    const { pinia, router } = setupApp({ shareMode: true });
    await router.isReady();
    const w = mount(App, { global: { plugins: [pinia, router] } });
    await nextTick();
    expect(w.text()).toContain("一時リンクで表示中です");
    expect(w.text()).not.toContain("まで有効");
    w.unmount();
  });

  it("webmcp guard callbacks run through registered tools", async () => {
    const registerTool = vi.fn();
    document.modelContext = { registerTool };
    const { pinia, router } = setupApp({ token: "dummy" });
    await router.isReady();
    const w = mount(App, { global: { plugins: [pinia, router] } });
    await nextTick();
    const tools = registerTool.mock.calls.map(([t]) => t);
    expect(tools.length).toBeGreaterThan(0);
    const ui = useUiStore();
    ui.privacyMode = true;
    ui.privacySuspended = false;
    const hidden = await tools[0].execute({});
    expect(hidden.error).toContain("hidden");
    ui.privacySuspended = true;
    const shown = await tools[0].execute({});
    expect(shown.error ?? "").not.toContain("hidden");
    w.unmount();
  });

  it("shows update bar when a new version is deployed", async () => {
    const script = document.createElement("script");
    script.src = "/asset/assets/index-old123.js";
    document.head.appendChild(script);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, text: async () => '<script src="/asset/assets/index-new456.js">' })),
    );
    const replace = vi.fn();
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      value: { ...originalLocation, pathname: "/asset/balance-sheet", hash: "", replace },
      configurable: true,
    });
    try {
      const { pinia, router } = setupApp({ token: "dummy" });
      await router.isReady();
      const w = mount(App, { global: { plugins: [pinia, router] } });
      await vi.waitFor(() => expect(w.text()).toContain("新しい版があります"));
      await w.find(".update-bar-button").trigger("click");
      expect(replace).toHaveBeenCalled();
      w.unmount();
    } finally {
      Object.defineProperty(window, "location", { value: originalLocation, configurable: true });
      script.remove();
    }
  });
});

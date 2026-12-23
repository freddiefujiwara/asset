import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import ShareSessionCard from "@/components/ShareSessionCard.vue";
import { usePortfolioStore } from "@/stores/portfolio";

function setup() {
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = usePortfolioStore();
  store.issueShare = vi.fn(async () => {
    store.issuedShare = { token: "dummy-token", expiresAt: new Date(Date.now() + 86400000).toISOString() };
  });
  store.revokeShare = vi.fn(async () => {
    store.issuedShare = null;
  });
  return { pinia, store };
}

describe("ShareSessionCard coverage", () => {
  beforeEach(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    });
  });
  it("issue, copy, reissue, revoke", async () => {
    const { pinia, store } = setup();
    const w = mount(ShareSessionCard, { global: { plugins: [pinia] } });
    await w.find("button").trigger("click");
    await nextTick();
    expect(store.issueShare).toHaveBeenCalled();
    expect(w.find("input.share-url").element.value).toContain("dummy-token");
    const btns = w.findAll("button");
    await btns[0].trigger("click");
    await nextTick();
    expect(w.text()).toContain("コピーしました");
    await w.findAll("button")[1].trigger("click");
    await w.findAll("button")[2].trigger("click");
    await nextTick();
    expect(store.revokeShare).toHaveBeenCalled();
    expect(w.text()).toContain("1か月間有効な閲覧用URLを発行");
  });
  it("issue/revoke failures with and without message", async () => {
    const { pinia, store } = setup();
    store.issueShare = vi.fn().mockRejectedValue(new Error("発行エラー"));
    const w = mount(ShareSessionCard, { global: { plugins: [pinia] } });
    await w.find("button").trigger("click");
    await nextTick();
    expect(w.text()).toContain("発行エラー");
    store.issueShare = vi.fn().mockRejectedValue({});
    await w.find("button").trigger("click");
    await nextTick();
    expect(w.text()).toContain("発行に失敗しました");
    store.issuedShare = { token: "t", expiresAt: "" };
    await nextTick();
    store.revokeShare = vi.fn().mockRejectedValue(new Error("無効化エラー"));
    await w.findAll("button")[2].trigger("click");
    await nextTick();
    expect(w.text()).toContain("無効化エラー");
    store.revokeShare = vi.fn().mockRejectedValue(null);
    await w.findAll("button")[2].trigger("click");
    await nextTick();
    expect(w.text()).toContain("無効化に失敗しました");
  });
  it("copy fallback success and failure", async () => {
    const { pinia, store } = setup();
    store.issuedShare = { token: "t", expiresAt: new Date(Date.now() + 3600000).toISOString() };
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockRejectedValue(new Error("no")) },
      configurable: true,
    });
    document.execCommand = vi.fn(() => true);
    const w = mount(ShareSessionCard, { global: { plugins: [pinia] }, attachTo: document.body });
    await w.findAll("button")[0].trigger("click");
    await nextTick();
    expect(w.text()).toContain("コピーしました");
    document.execCommand = vi.fn(() => false);
    await w.findAll("button")[0].trigger("click");
    await nextTick();
    expect(w.text()).toContain("コピーできませんでした");
    document.execCommand = vi.fn(() => { throw new Error("no"); });
    await w.findAll("button")[0].trigger("click");
    await nextTick();
    expect(w.text()).toContain("コピーできませんでした");
    w.unmount();
  });
  it("copy result is dropped when the share changes mid-copy", async () => {
    const { pinia, store } = setup();
    store.issuedShare = { token: "old", expiresAt: new Date(Date.now() + 3600000).toISOString() };
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: vi.fn(async () => {
          store.issuedShare = { token: "new", expiresAt: new Date(Date.now() + 3600000).toISOString() };
        }),
      },
      configurable: true,
    });
    const w = mount(ShareSessionCard, { global: { plugins: [pinia] } });
    await w.findAll("button")[0].trigger("click");
    await nextTick();
    expect(w.text()).not.toContain("コピーしました");
  });
  it("busy label while issuing", async () => {
    const { pinia, store } = setup();
    let resolve;
    store.issueShare = vi.fn(() => new Promise((r) => { resolve = r; }));
    const w = mount(ShareSessionCard, { global: { plugins: [pinia] } });
    const click = w.find("button").trigger("click");
    await nextTick();
    expect(w.text()).toContain("発行中…");
    resolve();
    await click;
  });
});

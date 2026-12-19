// The WebMCP tools wired as App.vue wires them, on the real portfolio
// store: after a sign-out, an account switch or a share link's expiry,
// the next tool call never answers with the old session's numbers.
// Synthetic data only.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import {
  getCurrentSessionKey,
  SESSION_TOKEN_STORAGE_KEY,
  SHARE_TOKEN_STORAGE_KEY,
  usePortfolioStore,
} from "@/stores/portfolio";
import { SESSION_CHANGED_ERROR, SESSION_EXPIRED_ERROR, withSessionGuard } from "@/webmcp";
import { createAssetWebMcpTools } from "@/webmcpTools";
import { DUMMY_FAMILY_CONFIG } from "../tests/helpers/dummyFamilyConfig";

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

const ok = (payload) => ({ ok: true, status: 200, json: async () => payload });

// Each synthetic session owns one deposit whose name says whose it is.
const BALANCES = { "owner-a": "1000", "owner-b": "2000", "share-a": "3000" };

function apiFetch(shareExpiresAt = "2099-01-01T00:00:00Z") {
  return vi.fn(async (url) => {
    const params = new URL(String(url)).searchParams;
    const token = params.get("session_token") || params.get("share_token") || "";
    const action = params.get("action");
    if (action === "exchange_session") return ok({ session_token: "owner-b" });
    if (action === "revoke_session") return ok({ ok: true });
    if (!BALANCES[token]) return ok({ status: 401, error: "unauthorized" });
    if (action === "family_config") return ok(DUMMY_FAMILY_CONFIG);
    return ok({
      details__portfolio_det_depo__t0: [{ "種類・名称": `預金-${token}`, "残高": BALANCES[token], "保有金融機関": "銀行" }],
      ...(token.startsWith("share-") ? { _share: { expires_at: shareExpiresAt } } : {}),
    });
  });
}

function guardedTools(store) {
  return withSessionGuard(createAssetWebMcpTools(store), getCurrentSessionKey, {
    isExpired: () => store.isShareExpired(),
  });
}

const listCash = (tools) =>
  tools.find((tool) => tool.name === "list_holdings").execute({ category: "cashLike" });

describe("WebMCP tools across sign-in changes", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.stubGlobal("localStorage", memoryStorage());
    vi.stubGlobal("sessionStorage", memoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("answers with the new account's data after a switch", async () => {
    vi.stubGlobal("fetch", apiFetch());
    localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-a");
    const store = usePortfolioStore();
    const tools = guardedTools(store);
    expect((await listCash(tools)).items.map((item) => item.name)).toEqual(["預金-owner-a"]);

    await store.exchangeSession("google-id-token");
    expect((await listCash(tools)).items.map((item) => item.name)).toEqual(["預金-owner-b"]);
  });

  it("answers with the new account's data when another tab switched it", async () => {
    vi.stubGlobal("fetch", apiFetch());
    localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-a");
    const store = usePortfolioStore();
    const tools = guardedTools(store);
    expect((await listCash(tools)).items.map((item) => item.name)).toEqual(["預金-owner-a"]);

    localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-b");
    expect((await listCash(tools)).items.map((item) => item.name)).toEqual(["預金-owner-b"]);
  });

  it("refuses after sign-out and keeps refusing once the old load lands", async () => {
    vi.stubGlobal("fetch", apiFetch());
    localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-a");
    const store = usePortfolioStore();
    const tools = guardedTools(store);
    const inFlight = listCash(tools);
    await store.revokeSession();
    expect(await inFlight).toEqual({ error: SESSION_CHANGED_ERROR });
    expect(store.data).toBeNull();
    expect(await listCash(tools)).toEqual({ error: SESSION_CHANGED_ERROR });
  });

  it("refuses once a share link's expiry has passed, though its token is unchanged", async () => {
    vi.stubGlobal("fetch", apiFetch("2026-06-01T00:00:00Z"));
    vi.useFakeTimers({ now: Date.parse("2026-05-31T00:00:00Z"), toFake: ["Date"] });
    try {
      sessionStorage.setItem(SHARE_TOKEN_STORAGE_KEY, "share-a");
      const store = usePortfolioStore();
      const tools = guardedTools(store);
      expect((await listCash(tools)).items.map((item) => item.name)).toEqual(["預金-share-a"]);

      vi.setSystemTime(Date.parse("2026-06-01T00:00:01Z"));
      expect(sessionStorage.getItem(SHARE_TOKEN_STORAGE_KEY)).toBe("share-a");
      expect(store.data).not.toBeNull();
      expect(await listCash(tools)).toEqual({ error: SESSION_EXPIRED_ERROR });
    } finally {
      vi.useRealTimers();
    }
  });
});

// The WebMCP tools wired as App.vue wires them, on the real portfolio
// store: after a sign-out, an account switch or a share link's expiry,
// the next tool call never answers with the old session's numbers.
// Synthetic data only.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import {
  getCurrentSessionKey,
  SESSION_EXPIRY_STORAGE_KEY,
  SESSION_TOKEN_STORAGE_KEY,
  SHARE_EXPIRY_STORAGE_KEY,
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
let BALANCES;
beforeEach(() => {
  BALANCES = { "owner-a": "1000", "owner-b": "2000", "share-a": "3000" };
});

function apiFetch(shareExpiresAt = "2099-01-01T00:00:00Z", { sessionExpiresAt } = {}) {
  return vi.fn(async (url) => {
    const params = new URL(String(url)).searchParams;
    const token = params.get("session_token") || params.get("share_token") || "";
    const action = params.get("action");
    if (action === "exchange_session") return ok({ session_token: "owner-b", expires_at: sessionExpiresAt });
    if (action === "revoke_session") return ok({ ok: true });
    if (!BALANCES[token]) return ok({ status: 401, error: "session expired or invalid" });
    if (action === "family_config") return ok(DUMMY_FAMILY_CONFIG);
    return ok({
      details__portfolio_det_depo__t0: [{ "種類・名称": `預金-${token}`, "残高": BALANCES[token], "保有金融機関": "銀行" }],
      ...(token.startsWith("share-") ? { _share: { expires_at: shareExpiresAt } } : {}),
    });
  });
}

function guardedTools(store) {
  return withSessionGuard(createAssetWebMcpTools(store), getCurrentSessionKey, {
    isExpired: () => store.isSessionExpired(),
  });
}

const listCash = (tools) =>
  tools.find((tool) => tool.name === "list_holdings").execute({ category: "cashLike" });
const cashNames = async (tools) => (await listCash(tools)).items.map((item) => item.name);
const cashAmounts = async (tools) => (await listCash(tools)).items.map((item) => item.amountYen);
const dataCalls = (fetchMock, token) =>
  fetchMock.mock.calls.filter(([url]) => {
    const params = new URL(String(url)).searchParams;
    return !params.get("action") && (params.get("session_token") || params.get("share_token")) === token;
  }).length;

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

  describe("when the sign-in's expiry is unknown (a login saved before expiries were kept)", () => {
    it("asks the API afresh on every call and answers with that answer, not the loaded data", async () => {
      const fetchMock = apiFetch();
      vi.stubGlobal("fetch", fetchMock);
      localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-a");
      const store = usePortfolioStore();
      await store.fetchPortfolio();
      expect(store.isSessionExpiryKnown()).toBe(false);
      expect(dataCalls(fetchMock, "owner-a")).toBe(1);

      BALANCES["owner-a"] = "1234";
      const tools = guardedTools(store);
      expect(await cashAmounts(tools)).toEqual([1234]);
      expect(dataCalls(fetchMock, "owner-a")).toBe(2);
      // The family config is asked again too, so nothing comes from before.
      expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("action=family_config"))).toHaveLength(2);
      expect(await cashAmounts(tools)).toEqual([1234]);
      expect(dataCalls(fetchMock, "owner-a")).toBe(3);
    });

    it("ends the sign-in and answers with an error when the API refuses it", async () => {
      vi.stubGlobal("fetch", apiFetch());
      localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-a");
      const store = usePortfolioStore();
      await store.fetchPortfolio();
      expect(store.data).not.toBeNull();

      delete BALANCES["owner-a"]; // the server no longer accepts the session
      const result = await listCash(guardedTools(store));
      expect(result.error).toEqual(expect.any(String));
      expect(result.items).toBeUndefined();
      expect(localStorage.getItem(SESSION_TOKEN_STORAGE_KEY)).toBeNull();
      expect(store.hasSession).toBe(false);
      expect(store.data).toBeNull();
      expect(await listCash(guardedTools(store))).toEqual({ error: SESSION_CHANGED_ERROR });
    });

    it("refuses with an error and ends the owner session when only the family config is refused", async () => {
      vi.stubGlobal("fetch", vi.fn(async (url) => {
        const params = new URL(String(url)).searchParams;
        if (params.get("action") === "family_config") return ok({ status: 401, error: "session expired or invalid" });
        return ok({ details__portfolio_det_depo__t0: [{ "種類・名称": "預金-owner-a", "残高": "1000", "保有金融機関": "銀行" }] });
      }));
      localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-a");
      const store = usePortfolioStore();
      const result = await listCash(guardedTools(store));
      expect(result.error).toEqual(expect.any(String));
      expect(result.items).toBeUndefined();
      expect(localStorage.getItem(SESSION_TOKEN_STORAGE_KEY)).toBeNull();
      expect(store.hasSession).toBe(false);
      expect(store.data).toBeNull();
      expect(store.error).toBe("AUTH 401: session expired or invalid");
      expect(await listCash(guardedTools(store))).toEqual({ error: expect.any(String) });
    });

    it("also refuses with an error for any other refusal of the owner session", async () => {
      vi.stubGlobal("fetch", vi.fn(async () => ok({ status: 403, error: "forbidden email" })));
      localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-a");
      const store = usePortfolioStore();
      expect((await listCash(guardedTools(store))).error).toEqual(expect.any(String));
      expect(localStorage.getItem(SESSION_TOKEN_STORAGE_KEY)).toBeNull();
      expect(store.error).toBe("AUTH 403: forbidden email");
    });
  });

  describe("saved expiries", () => {
    it("keeps a new sign-in's expiry across a reload and answers from loaded data until it passes", async () => {
      const fetchMock = apiFetch(undefined, { sessionExpiresAt: "2026-07-01T00:00:00Z" });
      vi.stubGlobal("fetch", fetchMock);
      vi.useFakeTimers({ now: Date.parse("2026-06-01T00:00:00Z"), toFake: ["Date"] });
      try {
        await usePortfolioStore().exchangeSession("google-id-token");
        expect(JSON.parse(localStorage.getItem(SESSION_EXPIRY_STORAGE_KEY))).toEqual({
          token: "owner-b",
          expiresAt: "2026-07-01T00:00:00Z",
        });

        // Reload: a new store restores the session with its expiry.
        setActivePinia(createPinia());
        const store = usePortfolioStore();
        expect(store.currentExpiresAt()).toBe("2026-07-01T00:00:00Z");
        const tools = guardedTools(store);
        expect(await cashNames(tools)).toEqual(["預金-owner-b"]);
        expect(await cashNames(tools)).toEqual(["預金-owner-b"]);
        expect(dataCalls(fetchMock, "owner-b")).toBe(1);

        vi.setSystemTime(Date.parse("2026-07-01T00:00:01Z"));
        expect(await listCash(tools)).toEqual({ error: SESSION_EXPIRED_ERROR });
      } finally {
        vi.useRealTimers();
      }
    });

    it("refuses at once, without asking the API, when a restored sign-in has already expired", async () => {
      const fetchMock = apiFetch();
      vi.stubGlobal("fetch", fetchMock);
      localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-a");
      localStorage.setItem(SESSION_EXPIRY_STORAGE_KEY, JSON.stringify({ token: "owner-a", expiresAt: "2000-01-01T00:00:00Z" }));
      const store = usePortfolioStore();
      expect(await listCash(guardedTools(store))).toEqual({ error: SESSION_EXPIRED_ERROR });

      // The page's own load ends it the same way.
      expect(await store.fetchPortfolio()).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(localStorage.getItem(SESSION_TOKEN_STORAGE_KEY)).toBeNull();
      expect(localStorage.getItem(SESSION_EXPIRY_STORAGE_KEY)).toBeNull();
      expect(store.error).toBe("AUTH 401: session expired or invalid");
    });

    it("ignores a saved expiry that belongs to another token", async () => {
      vi.stubGlobal("fetch", apiFetch());
      localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-a");
      localStorage.setItem(SESSION_EXPIRY_STORAGE_KEY, JSON.stringify({ token: "owner-x", expiresAt: "2099-01-01T00:00:00Z" }));
      const store = usePortfolioStore();
      expect(store.isSessionExpiryKnown()).toBe(false);
      localStorage.setItem(SESSION_EXPIRY_STORAGE_KEY, "not json");
      expect(store.isSessionExpiryKnown()).toBe(false);
    });

    it("keeps a share link's expiry across a reload and refuses once it has passed", async () => {
      const fetchMock = apiFetch("2026-06-01T00:00:00Z");
      vi.stubGlobal("fetch", fetchMock);
      vi.useFakeTimers({ now: Date.parse("2026-05-31T00:00:00Z"), toFake: ["Date"] });
      try {
        sessionStorage.setItem(SHARE_TOKEN_STORAGE_KEY, "share-a");
        await usePortfolioStore().fetchPortfolio();
        expect(JSON.parse(sessionStorage.getItem(SHARE_EXPIRY_STORAGE_KEY))).toEqual({
          token: "share-a",
          expiresAt: "2026-06-01T00:00:00Z",
        });

        setActivePinia(createPinia());
        const store = usePortfolioStore();
        expect(store.isSessionExpiryKnown()).toBe(true);
        vi.setSystemTime(Date.parse("2026-06-01T00:00:01Z"));
        expect(await listCash(guardedTools(store))).toEqual({ error: SESSION_EXPIRED_ERROR });
        expect(await store.fetchPortfolio()).toBeNull();
        expect(dataCalls(fetchMock, "share-a")).toBe(1);
        expect(store.shareMode).toBe(true);
        expect(store.shareExpiresAt).toBe("2026-06-01T00:00:00Z");
      } finally {
        vi.useRealTimers();
      }
    });
  });
});

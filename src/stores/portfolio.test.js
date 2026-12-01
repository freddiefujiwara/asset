import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { usePortfolioStore } from "./portfolio";
import { DUMMY_FAMILY_CONFIG } from "../../tests/helpers/dummyFamilyConfig";

// The store fetches action=family_config right after a successful
// data fetch; route that call to the dummy config and delegate
// every other call to the test's own data mock.
function stubFetchWithFamilyConfig(dataFetch) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url) =>
      String(url).includes("action=family_config")
        ? successResponse(DUMMY_FAMILY_CONFIG)
        : dataFetch(url),
    ),
  );
}

function successResponse(payload) {
  return {
    ok: true,
    status: 200,
    json: async () => payload,
  };
}

describe("portfolio store", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.unstubAllGlobals();
    vi.stubGlobal("localStorage", {
      getItem: vi.fn().mockReturnValue(""),
      setItem: vi.fn(),
      removeItem: vi.fn(),
    });
  });

  it("loads live data when api request succeeds", async () => {
    const payload = {
      breakdown: [{ category: "預金", amount_yen: "1,000", percentage: "100" }],
      "total-liability": [{ total_yen: "200" }],
      "breakdown-liability": [{ category: "カード", amount_yen: "200", percentage: "100" }],
    };

    stubFetchWithFamilyConfig(vi.fn().mockResolvedValue(successResponse(payload)));

    const store = usePortfolioStore();
    await store.fetchPortfolio();

    expect(store.loading).toBe(false);
    expect(store.error).toBe("");
    expect(store.source).toBe("live");
    expect(store.rawResponse).toEqual(payload);
    expect(store.data.totals.assetsYen).toBe(1000);
    expect(store.data.totals.liabilitiesYen).toBe(200);
  });

  it("loads the family config after a successful live fetch", async () => {
    const payload = { breakdown: [] };
    const dataFetch = vi.fn().mockResolvedValue(successResponse(payload));
    stubFetchWithFamilyConfig(dataFetch);

    const store = usePortfolioStore();
    await store.fetchPortfolio();

    expect(store.source).toBe("live");
    expect(store.familyConfig).toEqual(DUMMY_FAMILY_CONFIG);
  });

  it("does not overwrite a family config that is already published", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(successResponse(DUMMY_FAMILY_CONFIG)),
    );

    const store = usePortfolioStore();
    const existing = { ownerRules: [], birthDates: { self: "1979-09-02" } };
    store.familyConfig = existing;

    const result = await store.fetchFamilyConfig({});
    expect(result).toEqual(existing);
    expect(store.familyConfig).toEqual(existing);
    expect(store.familyConfig).not.toEqual(DUMMY_FAMILY_CONFIG);
  });

  it("requests the recent scope first and records the returned scope", async () => {
    const payload = { breakdown: [], mfcfScope: "recent" };
    const dataFetch = vi.fn().mockResolvedValue(successResponse(payload));
    stubFetchWithFamilyConfig(dataFetch);

    const store = usePortfolioStore();
    await store.fetchPortfolio();

    expect(String(dataFetch.mock.calls[0][0])).toContain("scope=recent");
    expect(store.dataScope).toBe("recent");
  });

  it("falls back to the requested scope when the payload does not echo one", async () => {
    const dataFetch = vi.fn().mockResolvedValue(successResponse({ breakdown: [] }));
    stubFetchWithFamilyConfig(dataFetch);

    const store = usePortfolioStore();
    await store.fetchPortfolio();

    expect(store.dataScope).toBe("recent");
  });

  it("ensureFullData upgrades a recent dataset to full without refetching the family config", async () => {
    const payloads = [
      { breakdown: [], mfcfScope: "recent" },
      { breakdown: [], mfcfScope: "full" },
    ];
    const dataFetch = vi.fn(async () => successResponse(payloads.shift()));
    stubFetchWithFamilyConfig(dataFetch);
    const fetchSpy = globalThis.fetch;

    const store = usePortfolioStore();
    await store.fetchPortfolio();
    expect(store.dataScope).toBe("recent");

    await store.ensureFullData();
    expect(store.dataScope).toBe("full");
    expect(dataFetch).toHaveBeenCalledTimes(2);
    expect(String(dataFetch.mock.calls[1][0])).toContain("scope=full");
    const configCalls = fetchSpy.mock.calls.filter(([url]) =>
      String(url).includes("action=family_config"),
    );
    expect(configCalls).toHaveLength(1);

    // Already full: a second call fetches nothing.
    await store.ensureFullData();
    expect(dataFetch).toHaveBeenCalledTimes(2);
  });

  it("keeps the full scope on later argument-less fetches", async () => {
    const payloads = [
      { breakdown: [], mfcfScope: "recent" },
      { breakdown: [], mfcfScope: "full" },
      { breakdown: [], mfcfScope: "full" },
    ];
    const dataFetch = vi.fn(async () => successResponse(payloads.shift()));
    stubFetchWithFamilyConfig(dataFetch);

    const store = usePortfolioStore();
    await store.fetchPortfolio();
    await store.ensureFullData();
    await store.fetchPortfolio();

    expect(dataFetch).toHaveBeenCalledTimes(3);
    expect(String(dataFetch.mock.calls[2][0])).toContain("scope=full");
    expect(store.dataScope).toBe("full");
  });

  it("ensureFullData does nothing for sample data", async () => {
    const dataFetch = vi.fn().mockRejectedValue(new Error("network down"));
    stubFetchWithFamilyConfig(dataFetch);

    const store = usePortfolioStore();
    await store.fetchPortfolio();
    expect(store.source).toBe("mock");
    expect(store.dataScope).toBe("full");

    await store.ensureFullData();
    // The initial load retried the dropped request twice (3 calls);
    // ensureFullData added none for sample data.
    expect(dataFetch).toHaveBeenCalledTimes(3);
  });

  it("does not publish data before the family config has loaded", async () => {
    // Regression: views react to store.data immediately and read the
    // family config synchronously while rendering. Publishing the
    // data first let a view render (and throw) while the config
    // request was still in flight, leaving a blank screen.
    let resolveConfig;
    const configResponse = new Promise((resolve) => {
      resolveConfig = resolve;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url) =>
        String(url).includes("action=family_config")
          ? configResponse
          : successResponse({ breakdown: [] }),
      ),
    );

    const store = usePortfolioStore();
    const pending = store.fetchPortfolio();
    // Let the data fetch resolve and the config fetch begin.
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(store.data).toBeNull();
    expect(store.source).toBe("");

    resolveConfig(successResponse(DUMMY_FAMILY_CONFIG));
    await pending;

    expect(store.source).toBe("live");
    expect(store.data).not.toBeNull();
    expect(store.familyConfig).toEqual(DUMMY_FAMILY_CONFIG);
  });

  it("shows the error state when the family config fetch fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url) =>
        String(url).includes("action=family_config")
          ? successResponse({ status: 401, error: "family config is not configured" })
          : successResponse({ breakdown: [] }),
      ),
    );

    const store = usePortfolioStore();
    await store.fetchPortfolio();

    expect(store.error).toContain("AUTH 401: family config is not configured");
    expect(store.data).toBeNull();
    expect(store.source).toBe("");
  });

  it("rejects an invalid family config payload", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url) =>
        String(url).includes("action=family_config")
          ? successResponse({ unexpected: true })
          : successResponse({ breakdown: [] }),
      ),
    );

    const store = usePortfolioStore();
    await store.fetchPortfolio();

    expect(store.error).toContain("family config response is invalid");
    expect(store.data).toBeNull();
  });

  it("uses a generic message when the family config auth error has no detail", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url) =>
        String(url).includes("action=family_config")
          ? successResponse({ status: 403 })
          : successResponse({ breakdown: [] }),
      ),
    );

    const store = usePortfolioStore();
    await store.fetchPortfolio();

    expect(store.error).toContain("AUTH 403: unauthorized");
    expect(store.data).toBeNull();
  });

  it("reports a generic failure when the config fetch rejects without a message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url) =>
        String(url).includes("action=family_config")
          ? Promise.reject({})
          : successResponse({ breakdown: [] }),
      ),
    );

    const store = usePortfolioStore();
    await store.fetchPortfolio();

    expect(store.error).toBe("family config load failed");
    expect(store.data).toBeNull();
    expect(store.source).toBe("");
  });

  it("fetchFamilyConfig surfaces HTTP errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }),
    );

    const store = usePortfolioStore();
    await expect(store.fetchFamilyConfig({ sessionToken: "t" })).rejects.toThrow("HTTP 500");
  });

  it("loads cashFlow data when present in api response", async () => {
    const payload = {
      breakdown: [],
      mfcf: [
        { date: "2026-02-12", amount: -3000, currency: "JPY", name: "Shop", category: "Food", is_transfer: false }
      ]
    };

    stubFetchWithFamilyConfig(vi.fn().mockResolvedValue(successResponse(payload)));

    const store = usePortfolioStore();
    await store.fetchPortfolio();

    expect(store.data.cashFlow).toHaveLength(1);
    expect(store.data.cashFlow[0].name).toBe("Shop");
  });

  it("sends session token as query param when localStorage has a session token", async () => {
    globalThis.localStorage.getItem.mockReturnValue("token-123");
    const fetchMock = vi.fn().mockResolvedValue(successResponse({ breakdown: [] }));
    vi.stubGlobal("fetch", fetchMock);

    const store = usePortfolioStore();
    await store.fetchPortfolio();

    const calledUrl = fetchMock.mock.calls[0][0];
    expect(calledUrl).toContain("session_token=token-123");
  });

  it("exchanges a google id token for a stored owner session", async () => {
    globalThis.localStorage.getItem.mockReturnValue("");
    const fetchMock = vi.fn().mockResolvedValue(successResponse({
      session_token: "session-xyz",
      expires_at: "2026-12-31T05:00:00.000Z",
      ttl_seconds: 2592000,
    }));
    vi.stubGlobal("fetch", fetchMock);

    const store = usePortfolioStore();
    const token = await store.exchangeSession("google-token-456");

    const calledUrl = fetchMock.mock.calls[0][0];
    expect(calledUrl).toContain("action=exchange_session");
    expect(calledUrl).toContain("id_token=google-token-456");
    expect(token).toBe("session-xyz");
    expect(globalThis.localStorage.setItem).toHaveBeenCalledWith("asset-session-token", "session-xyz");
    expect(store.hasSession).toBe(true);
  });

  it("shows cors error and does not fallback to mock when request is blocked", async () => {
    globalThis.localStorage.getItem.mockReturnValue("token-123");
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", fetchMock);

    const store = usePortfolioStore();
    await store.fetchPortfolio();

    // Each of the two requests (data + family config) is retried
    // twice before the failure is treated as terminal.
    expect(fetchMock).toHaveBeenCalledTimes(6);
    expect(store.source).toBe("");
    expect(store.data).toBe(null);
    expect(store.error).toContain("CORS blocked API request");
  });

  it("does not fallback to mock on auth error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        successResponse({ status: 403, error: "forbidden email" }),
      ),
    );

    const store = usePortfolioStore();
    await store.fetchPortfolio();

    expect(store.source).toBe("");
    expect(store.error).toContain("AUTH 403");
    expect(store.data).toBe(null);
    expect(store.loading).toBe(false);
  });

  it("does not retry automatically after terminal CORS error", async () => {
    globalThis.localStorage.getItem.mockReturnValue("token-123");
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", fetchMock);

    const store = usePortfolioStore();
    await store.fetchPortfolio();
    await store.fetchPortfolio();

    expect(fetchMock).toHaveBeenCalledTimes(6);
    expect(store.error).toContain("CORS blocked API request");
  });

  it("retries a dropped request and recovers without user action", async () => {
    globalThis.localStorage.getItem.mockReturnValue("token-123");
    const dataFetch = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Load failed"))
      .mockResolvedValue(successResponse({ breakdown: [] }));
    stubFetchWithFamilyConfig(dataFetch);

    const store = usePortfolioStore();
    await store.fetchPortfolio();

    expect(dataFetch).toHaveBeenCalledTimes(2);
    expect(store.source).toBe("live");
    expect(store.error).toBe("");
    expect(store.data).toBeTruthy();
  });

  it("reports a communication failure instead of mock when every retry is dropped", async () => {
    globalThis.localStorage.getItem.mockReturnValue("token-123");
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("Load failed"));
    vi.stubGlobal("fetch", fetchMock);

    const store = usePortfolioStore();
    await store.fetchPortfolio();

    expect(fetchMock).toHaveBeenCalledTimes(6);
    expect(store.source).toBe("");
    expect(store.data).toBe(null);
    expect(store.error).toContain("通信に失敗しました");

    // The state is not terminal: the next load tries again and
    // recovers once the network does.
    stubFetchWithFamilyConfig(vi.fn().mockResolvedValue(successResponse({ breakdown: [] })));
    await store.fetchPortfolio();
    expect(store.source).toBe("live");
    expect(store.error).toBe("");
  });


  it("reports the api auth error when no token is stored", async () => {
    globalThis.localStorage.getItem.mockReturnValue("");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(successResponse({ status: 401, error: "missing id token" })),
    );

    const store = usePortfolioStore();
    await store.fetchPortfolio();

    expect(store.source).toBe("");
    expect(store.data).toBe(null);
    expect(store.error).toContain("AUTH 401: missing id token");
  });

  it("clears the stored session when api reports it expired or invalid", async () => {
    globalThis.localStorage.getItem.mockReturnValue("token-123");
    const fetchMock = vi
      .fn()
      .mockResolvedValue(successResponse({ status: 401, error: "session expired or invalid" }));
    vi.stubGlobal("fetch", fetchMock);

    const store = usePortfolioStore();
    await store.fetchPortfolio();

    expect(store.error).toContain("AUTH 401: session expired or invalid");
    expect(store.hasSession).toBe(false);
    expect(globalThis.localStorage.removeItem).toHaveBeenCalledWith("asset-session-token");
    expect(store.source).toBe("");
  });

  it("allows retry after auth error", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(successResponse({ status: 403, error: "forbidden email" }))
      .mockResolvedValueOnce(successResponse({ breakdown: [] }));
    stubFetchWithFamilyConfig(fetchMock);

    const store = usePortfolioStore();
    await store.fetchPortfolio();
    await store.fetchPortfolio();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(store.source).toBe("live");
    expect(store.error).toBe("");
  });

  it("falls back to mock data when api request fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network down")));

    const store = usePortfolioStore();
    await store.fetchPortfolio();

    expect(store.loading).toBe(false);
    expect(store.source).toBe("mock");
    expect(store.error).toContain("network down");
    expect(store.error).toContain("fallback to mock");
    expect(store.rawResponse).toBeTruthy();
    expect(store.data).toBeTruthy();
    expect(Array.isArray(store.data.holdings.cashLike)).toBe(true);
  });

  it("falls back to mock data when api response is not ok", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        json: async () => ({}),
      }),
    );

    const store = usePortfolioStore();
    await store.fetchPortfolio();

    expect(store.source).toBe("mock");
    expect(store.source).toBe("mock");
    expect(store.error).toContain("HTTP 503");
    expect(store.loading).toBe(false);
  });

  it("returns early if already loading", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Promise(() => {})); // never resolves
    vi.stubGlobal("fetch", fetchMock);

    const store = usePortfolioStore();
    const firstCall = store.fetchPortfolio();
    expect(store.loading).toBe(true);

    const secondCall = store.fetchPortfolio();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await secondCall;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("handles payload in data property", async () => {
    const payload = {
      data: {
        breakdown: [],
        "total-liability": [],
      }
    };
    stubFetchWithFamilyConfig(vi.fn().mockResolvedValue(successResponse(payload)));
    const store = usePortfolioStore();
    await store.fetchPortfolio();
    expect(store.source).toBe("live");
  });

  it("handles errors without message", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue({})); // No .message
    const store = usePortfolioStore();
    await store.fetchPortfolio();
    expect(store.error).toContain("unknown error");
  });

  it("falls back to mock if Failed to Fetch occurs without token", async () => {
    globalThis.localStorage.getItem.mockReturnValue("");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const store = usePortfolioStore();
    await store.fetchPortfolio();
    expect(store.source).toBe("mock");
  });

  it("handles missing error field in auth response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(successResponse({ status: 401 })), // no error field
    );
    const store = usePortfolioStore();
    await store.fetchPortfolio();
    expect(store.error).toContain("unauthorized");
  });

  it("handles missing localStorage or null token safely", async () => {
    // Test ?? "" when getItem returns null
    globalThis.localStorage.getItem.mockReturnValue(null);
    const fetchMock = vi.fn().mockResolvedValue(successResponse({ breakdown: [] }));
    vi.stubGlobal("fetch", fetchMock);

    const store = usePortfolioStore();
    await store.fetchPortfolio();
    expect(fetchMock.mock.calls[0][0]).not.toContain("id_token=");

    // Test globalThis.localStorage?. fallback (by deleting it)
    const originalLocalStorage = globalThis.localStorage;
    delete globalThis.localStorage;
    try {
      // Need to re-create store or re-trigger buildApiUrlWithToken?
      // usePortfolioStore is already defined, but getGoogleIdToken is called inside actions
      await store.fetchPortfolio();
    } finally {
      globalThis.localStorage = originalLocalStorage;
    }
  });

  it("sets source to 'mock' and populates data when fetch fails without idToken", async () => {
    globalThis.localStorage.getItem.mockReturnValue("");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("API unreachable")));
    const store = usePortfolioStore();
    await store.fetchPortfolio();
    expect(store.source).toBe("mock");
    expect(store.data).not.toBeNull();
  });

  describe("share sessions", () => {
    beforeEach(() => {
      sessionStorage.clear();
      vi.stubGlobal("location", { hash: "" });
    });

    it("fetches data with the share token from the URL hash", async () => {
      vi.stubGlobal("location", { hash: "#share=share-token-1" });
      const fetchMock = vi.fn().mockResolvedValue(
        successResponse({ breakdown: [], _share: { expires_at: "2026-12-01T22:56:56.075Z" } }),
      );
      stubFetchWithFamilyConfig(fetchMock);

      const store = usePortfolioStore();
      await store.fetchPortfolio();

      expect(fetchMock.mock.calls[0][0]).toContain("share_token=share-token-1");
      expect(store.shareMode).toBe(true);
      expect(store.hasSession).toBe(false);
      expect(store.shareExpiresAt).toBe("2026-12-01T22:56:56.075Z");
      expect(store.source).toBe("live");
      expect(sessionStorage.getItem("asset-share-token")).toBe("share-token-1");
    });

    it("reuses the share token stored in sessionStorage", async () => {
      sessionStorage.setItem("asset-share-token", "stored-token");
      const fetchMock = vi.fn().mockResolvedValue(successResponse({ breakdown: [] }));
      vi.stubGlobal("fetch", fetchMock);

      const store = usePortfolioStore();
      await store.fetchPortfolio();

      expect(fetchMock.mock.calls[0][0]).toContain("share_token=stored-token");
      expect(store.shareMode).toBe(true);
      expect(store.shareExpiresAt).toBe("");
    });

    it("marks hasSession when signed in and does not enter share mode", async () => {
      globalThis.localStorage.getItem.mockReturnValue("token-123");
      vi.stubGlobal("location", { hash: "#share=ignored-token" });
      const fetchMock = vi.fn().mockResolvedValue(successResponse({ breakdown: [] }));
      vi.stubGlobal("fetch", fetchMock);

      const store = usePortfolioStore();
      await store.fetchPortfolio();

      expect(fetchMock.mock.calls[0][0]).toContain("session_token=token-123");
      expect(fetchMock.mock.calls[0][0]).not.toContain("share_token=");
      expect(store.hasSession).toBe(true);
      expect(store.shareMode).toBe(false);
    });

    it("shows an auth error for an expired share token", async () => {
      vi.stubGlobal("location", { hash: "#share=expired-token" });
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          successResponse({ status: 401, error: "share session expired or invalid" }),
        ),
      );

      const store = usePortfolioStore();
      await store.fetchPortfolio();

      expect(store.error).toBe("AUTH 401: share session expired or invalid");
      expect(store.data).toBe(null);
      expect(store.source).toBe("");
    });

    it("does not fall back to mock data in share mode", async () => {
      vi.stubGlobal("location", { hash: "#share=share-token-1" });
      vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network down")));

      const store = usePortfolioStore();
      await store.fetchPortfolio();

      expect(store.error).toBe("network down");
      expect(store.data).toBe(null);
      expect(store.source).toBe("");
    });

    it("issues a share session with the stored owner session", async () => {
      globalThis.localStorage.getItem.mockReturnValue("token-123");
      const fetchMock = vi.fn().mockResolvedValue(
        successResponse({
          share_token: "issued-token",
          expires_at: "2026-12-01T22:56:56.075Z",
          ttl_seconds: 2592000,
        }),
      );
      vi.stubGlobal("fetch", fetchMock);

      const store = usePortfolioStore();
      const issued = await store.issueShare();

      expect(fetchMock.mock.calls[0][0]).toContain("action=issue_share");
      expect(fetchMock.mock.calls[0][0]).toContain("session_token=token-123");
      expect(issued).toEqual({ token: "issued-token", expiresAt: "2026-12-01T22:56:56.075Z" });
      expect(store.issuedShare).toEqual(issued);
    });

    it("issues a share session without a session token param when none is stored", async () => {
      const fetchMock = vi.fn().mockResolvedValue(
        successResponse({ share_token: "t", expires_at: "2026-12-01T00:00:00.000Z" }),
      );
      vi.stubGlobal("fetch", fetchMock);

      const store = usePortfolioStore();
      await store.issueShare();

      expect(fetchMock.mock.calls[0][0]).toContain("action=issue_share");
      expect(fetchMock.mock.calls[0][0]).not.toContain("session_token=");
    });

    it("throws on auth error responses when issuing", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(successResponse({ status: 403, error: "forbidden email" })),
      );
      const store = usePortfolioStore();
      await expect(store.issueShare()).rejects.toThrow("AUTH 403: forbidden email");
    });

    it("throws a default message when the auth error has no error field", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(successResponse({ status: 401 })),
      );
      const store = usePortfolioStore();
      await expect(store.issueShare()).rejects.toThrow("AUTH 401: unauthorized");
    });

    it("throws on HTTP errors when issuing", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }),
      );
      const store = usePortfolioStore();
      await expect(store.issueShare()).rejects.toThrow("HTTP 500");
    });

    it("revokes the issued share session", async () => {
      const fetchMock = vi.fn().mockResolvedValue(successResponse({ revoked: true }));
      vi.stubGlobal("fetch", fetchMock);

      const store = usePortfolioStore();
      store.issuedShare = { token: "t", expiresAt: "2026-12-01T00:00:00.000Z" };
      await store.revokeShare();

      expect(fetchMock.mock.calls[0][0]).toContain("action=revoke_share");
      expect(store.issuedShare).toBe(null);
    });

    it("throws on auth error responses when revoking", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(successResponse({ status: 401, error: "missing id token" })),
      );
      const store = usePortfolioStore();
      await expect(store.revokeShare()).rejects.toThrow("AUTH 401: missing id token");
    });

    it("throws on HTTP errors when revoking", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }),
      );
      const store = usePortfolioStore();
      await expect(store.revokeShare()).rejects.toThrow("HTTP 500");
    });
  });

});

describe("portfolio store owner session lifecycle", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.unstubAllGlobals();
    vi.stubGlobal("localStorage", {
      getItem: vi.fn().mockReturnValue(""),
      setItem: vi.fn(),
      removeItem: vi.fn(),
    });
    globalThis.sessionStorage?.clear();
  });

  it("throws when the session exchange returns an HTTP error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }));
    const store = usePortfolioStore();
    await expect(store.exchangeSession("google-id-token")).rejects.toThrow("HTTP 500");
    expect(store.hasSession).toBe(false);
  });

  it("returns an empty token and records the error when the exchange is rejected", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(successResponse({ status: 403, error: "forbidden email" })));
    const store = usePortfolioStore();
    const token = await store.exchangeSession("google-id-token");
    expect(token).toBe("");
    expect(store.error).toBe("AUTH 403: forbidden email");
    expect(store.hasSession).toBe(false);
  });

  it("uses a generic message when the exchange rejection has no error detail", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(successResponse({ status: 401 })));
    const store = usePortfolioStore();
    const token = await store.exchangeSession("google-id-token");
    expect(token).toBe("");
    expect(store.error).toBe("AUTH 401: unauthorized");
  });

  it("returns an empty token when the exchange response has no session token", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(successResponse({ expires_at: "2026-12-31T05:00:00.000Z" })));
    const store = usePortfolioStore();
    const token = await store.exchangeSession("google-id-token");
    expect(token).toBe("");
    expect(store.hasSession).toBe(false);
  });

  it("revokes the owner session and clears the stored token", async () => {
    globalThis.localStorage.getItem.mockReturnValue("token-123");
    const fetchMock = vi.fn().mockResolvedValue(successResponse({ revoked: true }));
    vi.stubGlobal("fetch", fetchMock);
    const store = usePortfolioStore();
    await store.revokeSession();
    expect(fetchMock.mock.calls[0][0]).toContain("action=revoke_session");
    expect(globalThis.localStorage.removeItem).toHaveBeenCalledWith("asset-session-token");
    expect(store.hasSession).toBe(false);
  });

  it("revokeSession does not call the API when no session is stored", async () => {
    const fetchMock = vi.fn().mockResolvedValue(successResponse({ revoked: true }));
    vi.stubGlobal("fetch", fetchMock);
    const store = usePortfolioStore();
    await store.revokeSession();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(store.hasSession).toBe(false);
  });

  it("revokeSession still clears the local session when the API call fails", async () => {
    globalThis.localStorage.getItem.mockReturnValue("token-123");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network down")));
    const store = usePortfolioStore();
    await expect(store.revokeSession()).resolves.toBeUndefined();
    expect(globalThis.localStorage.removeItem).toHaveBeenCalledWith("asset-session-token");
    expect(store.hasSession).toBe(false);
  });

  it("throws a default message when revoking a share fails auth without detail", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(successResponse({ status: 401 })));
    const store = usePortfolioStore();
    await expect(store.revokeShare()).rejects.toThrow("AUTH 401: unauthorized");
  });

  it("fetches without any token parameters when nothing is stored", async () => {
    const fetchMock = vi.fn().mockResolvedValue(successResponse({ breakdown: [] }));
    vi.stubGlobal("fetch", fetchMock);
    const store = usePortfolioStore();
    await store.fetchPortfolio();
    const calledUrl = fetchMock.mock.calls[0][0];
    expect(calledUrl).not.toContain("session_token=");
    expect(calledUrl).not.toContain("share_token=");
    expect(store.shareMode).toBe(false);
  });

  it("fetchIncome returns normalized rows for an owner session", async () => {
    globalThis.localStorage.getItem.mockReturnValue("token-123");
    const fetchMock = vi.fn().mockResolvedValue(
      successResponse({ income: [{ year: 2025, payment: "100" }, { year: 2024, payment: 90 }] }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const store = usePortfolioStore();
    const rows = await store.fetchIncome();

    expect(fetchMock.mock.calls[0][0]).toContain("action=income");
    expect(fetchMock.mock.calls[0][0]).toContain("session_token=token-123");
    expect(rows.map((row) => row.year)).toEqual([2024, 2025]);
    expect(store.income).toEqual(rows);

    // A second call is served from the store without refetching.
    await store.fetchIncome();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("fetchIncome exposes incomeLoading while the request is in flight", async () => {
    globalThis.localStorage.getItem.mockReturnValue("token-123");
    let resolveFetch;
    const fetchMock = vi.fn().mockReturnValue(
      new Promise((resolve) => {
        resolveFetch = resolve;
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const store = usePortfolioStore();
    expect(store.incomeLoading).toBe(false);
    const pending = store.fetchIncome();
    expect(store.incomeLoading).toBe(true);
    resolveFetch(successResponse({ income: [{ year: 2025, payment: 100 }] }));
    await pending;
    expect(store.incomeLoading).toBe(false);
  });

  it("fetchIncome returns normalized rows for a share token", async () => {
    globalThis.sessionStorage.setItem("asset-share-token", "share-xyz");
    try {
      const fetchMock = vi.fn().mockResolvedValue(
        successResponse({ income: [{ year: 2025, payment: 100 }] }),
      );
      vi.stubGlobal("fetch", fetchMock);

      const store = usePortfolioStore();
      const rows = await store.fetchIncome();

      expect(fetchMock.mock.calls[0][0]).toContain("action=income");
      expect(fetchMock.mock.calls[0][0]).toContain("share_token=share-xyz");
      expect(rows.map((row) => row.year)).toEqual([2025]);
      expect(store.income).toEqual(rows);
    } finally {
      globalThis.sessionStorage.removeItem("asset-share-token");
    }
  });

  it("fetchIncome does nothing without an owner session", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const store = usePortfolioStore();
    await expect(store.fetchIncome()).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(store.income).toBeNull();
  });

  it("fetchIncome swallows HTTP errors and leaves income unset", async () => {
    globalThis.localStorage.getItem.mockReturnValue("token-123");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }),
    );

    const store = usePortfolioStore();
    await expect(store.fetchIncome()).resolves.toBeNull();
    expect(store.income).toBeNull();
  });

  it("fetchIncome swallows auth failures and malformed payloads", async () => {
    globalThis.localStorage.getItem.mockReturnValue("token-123");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(successResponse({ status: 401, error: "unauthorized" })),
    );

    const store = usePortfolioStore();
    await expect(store.fetchIncome()).resolves.toBeNull();

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(successResponse({ income: "nope" })));
    await expect(store.fetchIncome()).resolves.toBeNull();
    expect(store.income).toBeNull();
  });

  it("fetchIncome swallows network errors", async () => {
    globalThis.localStorage.getItem.mockReturnValue("token-123");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    const store = usePortfolioStore();
    await expect(store.fetchIncome()).resolves.toBeNull();
    expect(store.income).toBeNull();
  });

  it("fetches without any token parameters when location is unavailable", async () => {
    const fetchMock = vi.fn().mockResolvedValue(successResponse({ breakdown: [] }));
    vi.stubGlobal("fetch", fetchMock);
    const originalLocation = globalThis.location;
    vi.stubGlobal("location", undefined);
    try {
      const store = usePortfolioStore();
      await store.fetchPortfolio();
    } finally {
      vi.stubGlobal("location", originalLocation);
    }
    const calledUrl = fetchMock.mock.calls[0][0];
    expect(calledUrl).not.toContain("session_token=");
    expect(calledUrl).not.toContain("share_token=");
  });
});

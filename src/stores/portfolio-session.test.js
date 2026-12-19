// A load must only ever publish its result under the sign-in it started
// with: sign-out, account switch, a share link expiring or another tab
// changing the stored token all invalidate loads still in flight and
// drop what was loaded before. Synthetic data only.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import {
  getCurrentSessionKey,
  SESSION_EXPIRY_STORAGE_KEY,
  SESSION_TOKEN_STORAGE_KEY,
  SHARE_EXPIRY_STORAGE_KEY,
  SHARE_TOKEN_STORAGE_KEY,
  usePortfolioStore,
} from "./portfolio";
import { hasFamilyConfig } from "@/domain/familyConfig";
import { DUMMY_FAMILY_CONFIG } from "../../tests/helpers/dummyFamilyConfig";

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

const ok = (payload) => ({ ok: true, status: 200, json: async () => payload });

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// Portfolio payload whose single deposit amount tells the sessions apart.
const payloadFor = (yen) => ({
  details__portfolio_det_depo__t0: [{ "種類・名称": "普通預金", "残高": String(yen), "保有金融機関": "銀行A" }],
});

/**
 * fetch stub: every request waits on a deferred keyed by
 * "<action or data>:<token>", so a test decides when (and whether)
 * each answer arrives.
 */
function controllableFetch() {
  // Per key, a queue of deferreds: the n-th request for a key gets the
  // n-th answer for it, whichever comes first.
  const queues = new Map();
  const queue = (key) => {
    if (!queues.has(key)) queues.set(key, { items: [], requested: 0, answered: 0 });
    return queues.get(key);
  };
  const slot = (q, index) => {
    while (q.items.length <= index) q.items.push(deferred());
    return q.items[index];
  };
  const keyOf = (url) => {
    const params = new URL(url).searchParams;
    const token = params.get("session_token") || params.get("share_token") || "";
    return `${params.get("action") || "data"}:${token}`;
  };
  const fetchMock = vi.fn((url) => {
    const q = queue(keyOf(String(url)));
    return slot(q, q.requested++).promise;
  });
  const answer = (key, response) => {
    const q = queue(key);
    slot(q, q.answered++).resolve(response);
  };
  const fail = (key, error) => {
    const q = queue(key);
    slot(q, q.answered++).reject(error);
  };
  return { fetchMock, answer, fail };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("portfolio store: loads are tied to the sign-in they started under", () => {
  let net;

  beforeEach(() => {
    setActivePinia(createPinia());
    vi.unstubAllGlobals();
    vi.stubGlobal("localStorage", memoryStorage());
    vi.stubGlobal("sessionStorage", memoryStorage());
    net = controllableFetch();
    vi.stubGlobal("fetch", net.fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  async function signedInWithData(token, yen) {
    localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, token);
    const store = usePortfolioStore();
    const load = store.fetchPortfolio();
    net.answer(`family_config:${token}`, ok(DUMMY_FAMILY_CONFIG));
    net.answer(`data:${token}`, ok(payloadFor(yen)));
    await load;
    return store;
  }

  it("keys sessions by owner session first, then share token", () => {
    expect(getCurrentSessionKey()).toBe("");
    sessionStorage.setItem(SHARE_TOKEN_STORAGE_KEY, "share-x");
    expect(getCurrentSessionKey()).toBe("share:share-x");
    localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-x");
    expect(getCurrentSessionKey()).toBe("session:owner-x");
  });

  it("records which sign-in the published data belongs to", async () => {
    const store = await signedInWithData("owner-a", 1000);
    expect(store.source).toBe("live");
    expect(store.dataSessionKey).toBe("session:owner-a");
    expect(store.data.holdings.cashLike[0]["残高"]).toBe("1000");
  });

  it("drops a load that was still running when the user signed out", async () => {
    localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-a");
    const store = usePortfolioStore();
    const load = store.fetchPortfolio();
    net.answer("family_config:owner-a", ok(DUMMY_FAMILY_CONFIG));
    await flush();

    net.answer("revoke_session:owner-a", ok({ ok: true }));
    await store.revokeSession();
    expect(store.loading).toBe(false);

    net.answer("data:owner-a", ok(payloadFor(1000)));
    await load;

    expect(store.data).toBeNull();
    expect(store.source).toBe("");
    expect(store.familyConfig).toBeNull();
    expect(store.loading).toBe(false);
  });

  it("lets the post-sign-out load run instead of waiting on the old one", async () => {
    localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-a");
    const store = usePortfolioStore();
    const oldLoad = store.fetchPortfolio();
    net.answer("revoke_session:owner-a", ok({ ok: true }));
    await store.revokeSession();

    const newLoad = store.fetchPortfolio();
    expect(net.fetchMock.mock.calls.some(([url]) => !String(url).includes("owner-a"))).toBe(true);
    net.answer("family_config:", ok({ status: 401, error: "unauthorized" }));
    net.answer("data:", ok({ status: 401, error: "unauthorized" }));
    await newLoad;
    net.answer("data:owner-a", ok(payloadFor(1000)));
    net.answer("family_config:owner-a", ok(DUMMY_FAMILY_CONFIG));
    await oldLoad;

    expect(store.data).toBeNull();
    expect(store.error).toBe("AUTH 401: unauthorized");
  });

  it("publishes only the new account's data after a switch mid-load", async () => {
    localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-a");
    const store = usePortfolioStore();
    const loadA = store.fetchPortfolio();

    net.answer("exchange_session:", ok({ session_token: "owner-b" }));
    await store.exchangeSession("google-id-token");
    const loadB = store.fetchPortfolio();
    net.answer("family_config:owner-b", ok(DUMMY_FAMILY_CONFIG));
    net.answer("data:owner-b", ok(payloadFor(2000)));
    await loadB;

    // The old account's answers arrive last and must not win.
    net.answer("family_config:owner-a", ok(DUMMY_FAMILY_CONFIG));
    net.answer("data:owner-a", ok(payloadFor(1000)));
    await loadA;

    expect(store.data.holdings.cashLike[0]["残高"]).toBe("2000");
    expect(store.dataSessionKey).toBe("session:owner-b");
    expect(store.loading).toBe(false);
  });

  it("drops a load whose token was changed by another tab, and what was loaded before", async () => {
    const store = await signedInWithData("owner-a", 1000);
    const reload = store.fetchPortfolio();
    localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-b");
    net.answer("data:owner-a", ok(payloadFor(1500)));
    await reload;

    expect(store.data).toBeNull();
    expect(store.dataSessionKey).toBe("");
    expect(store.loading).toBe(false);
  });

  it("drops a first load that finishes while the family config is pending across a switch", async () => {
    localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-a");
    const store = usePortfolioStore();
    const load = store.fetchPortfolio();
    net.answer("data:owner-a", ok(payloadFor(1000)));
    await flush();

    net.answer("revoke_session:owner-a", ok({ ok: true }));
    await store.revokeSession();
    net.answer("family_config:owner-a", ok(DUMMY_FAMILY_CONFIG));
    await load;

    expect(store.data).toBeNull();
    expect(store.error).toBe("");
    expect(store.familyConfig).toBeNull();
    expect(hasFamilyConfig()).toBe(false);
  });

  it("does not record a network failure that comes back after a sign-out", async () => {
    localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-a");
    const store = usePortfolioStore();
    const load = store.fetchPortfolio();
    net.answer("family_config:owner-a", ok(DUMMY_FAMILY_CONFIG));
    net.answer("revoke_session:owner-a", ok({ ok: true }));
    await store.revokeSession();
    net.answer("data:owner-a", { ok: false, status: 500 });
    await load;

    expect(store.error).toBe("");
    expect(store.source).toBe("");
  });

  it("refuses to publish a family config loaded for another sign-in", async () => {
    const store = usePortfolioStore();
    localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-a");
    const sameEpochOtherToken = store.fetchFamilyConfig({ sessionToken: "owner-old" });
    net.answer("family_config:owner-old", ok(DUMMY_FAMILY_CONFIG));
    await expect(sameEpochOtherToken).rejects.toThrow("sign-in changed");

    const oldEpoch = store.fetchFamilyConfig({ sessionToken: "owner-a", epoch: store.sessionEpoch - 1 });
    net.answer("family_config:owner-a", ok(DUMMY_FAMILY_CONFIG));
    await expect(oldEpoch).rejects.toThrow("sign-in changed");
    expect(store.familyConfig).toBeNull();
  });

  it("drops income that arrives after a sign-out or a token change", async () => {
    localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-a");
    const store = usePortfolioStore();
    const income = store.fetchIncome();
    expect(store.incomeLoading).toBe(true);
    net.answer("revoke_session:owner-a", ok({ ok: true }));
    await store.revokeSession();
    net.answer("income:owner-a", ok({ income: [{ year: 2025, gross: 1 }] }));
    await expect(income).resolves.toBeNull();
    expect(store.income).toBeNull();
    expect(store.incomeLoading).toBe(false);

    localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-b");
    const incomeB = store.fetchIncome();
    localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-c");
    net.answer("income:owner-b", ok({ income: [{ year: 2025, gross: 1 }] }));
    await expect(incomeB).resolves.toBeNull();
    expect(store.income).toBeNull();
    expect(store.incomeLoading).toBe(false);
  });

  it("does not show a share link issued for a session that has since ended", async () => {
    localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-a");
    const store = usePortfolioStore();
    const issuing = store.issueShare();
    net.answer("revoke_session:owner-a", ok({ ok: true }));
    await store.revokeSession();
    net.answer("issue_share:owner-a", ok({ share_token: "share-synthetic", expires_at: "2099-01-01T00:00:00Z" }));
    await expect(issuing).rejects.toThrow("sign-in changed");
    expect(store.issuedShare).toBeNull();
  });

  it("clears income and family config when the API refuses the sign-in", async () => {
    const store = await signedInWithData("owner-a", 1000);
    store.income = [{ year: 2025 }];
    const reload = store.fetchPortfolio();
    net.answer("data:owner-a", ok({ status: 401, error: "session expired or invalid" }));
    await reload;

    expect(store.error).toBe("AUTH 401: session expired or invalid");
    expect(store.data).toBeNull();
    expect(store.income).toBeNull();
    expect(store.familyConfig).toBeNull();
    expect(localStorage.getItem(SESSION_TOKEN_STORAGE_KEY)).toBeNull();
    expect(store.loading).toBe(false);
  });

  it("tags sample data with the session it fell back under", async () => {
    localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-a");
    const store = usePortfolioStore();
    const load = store.fetchPortfolio();
    net.fail("family_config:owner-a", new Error("boom"));
    net.answer("data:owner-a", { ok: false, status: 500 });
    await load;
    expect(store.source).toBe("mock");
    expect(store.dataSessionKey).toBe("session:owner-a");
  });

  it("ensureCurrentSession drops data loaded under other credentials only", async () => {
    const store = await signedInWithData("owner-a", 1000);
    store.ensureCurrentSession();
    expect(store.data).not.toBeNull();

    localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-b");
    store.ensureCurrentSession();
    expect(store.data).toBeNull();

    const epoch = store.sessionEpoch;
    store.ensureCurrentSession();
    expect(store.sessionEpoch).toBe(epoch);
  });

  it("knows when the open share link has expired", () => {
    const store = usePortfolioStore();
    const now = Date.parse("2026-06-01T00:00:00Z");
    store.shareExpiresAt = "2026-05-31T23:59:59Z";
    expect(store.isShareExpired(now)).toBe(false); // not in share mode

    store.shareMode = true;
    expect(store.isShareExpired(now)).toBe(true);
    expect(store.isShareExpired(Date.parse("2026-05-01T00:00:00Z"))).toBe(false);

    store.shareExpiresAt = "";
    expect(store.isShareExpired(now)).toBe(false); // unknown expiry: left to the API
    store.shareExpiresAt = "2026-05-31T23:59:59Z";
    vi.useFakeTimers({ now });
    expect(store.isShareExpired()).toBe(true);
  });

  it("drops a share viewer's data once the link's expiry has passed", async () => {
    vi.useFakeTimers({ now: Date.parse("2026-05-30T00:00:00Z"), toFake: ["Date"] });
    sessionStorage.setItem(SHARE_TOKEN_STORAGE_KEY, "share-a");
    const store = usePortfolioStore();
    const load = store.fetchPortfolio();
    net.answer("family_config:share-a", ok(DUMMY_FAMILY_CONFIG));
    net.answer("data:share-a", ok({ ...payloadFor(1000), _share: { expires_at: "2026-06-01T00:00:00Z" } }));
    await load;
    expect(store.shareMode).toBe(true);
    expect(store.data).not.toBeNull();

    expect(store.expireShareIfPast(Date.parse("2026-05-31T00:00:00Z"))).toBe(false);
    expect(store.data).not.toBeNull();

    expect(store.expireShareIfPast(Date.parse("2026-06-01T00:00:01Z"))).toBe(true);
    expect(store.data).toBeNull();
    expect(store.familyConfig).toBeNull();
    expect(store.shareMode).toBe(true);
    expect(store.shareExpiresAt).toBe("2026-06-01T00:00:00Z");
  });

  describe("expiry is checked right before anything fetched is written", () => {
    const START = Date.parse("2026-05-31T23:59:00Z");
    const EXPIRES = "2026-06-01T00:00:00Z";
    const AFTER = Date.parse("2026-06-01T00:00:01Z");
    const shareAnswer = (yen) => ok({ ...payloadFor(yen), _share: { expires_at: EXPIRES } });

    beforeEach(() => {
      vi.useFakeTimers({ now: START, toFake: ["Date"] });
    });

    it("publishes nothing when a share link expires between the fetch and the commit", async () => {
      sessionStorage.setItem(SHARE_TOKEN_STORAGE_KEY, "share-a");
      const store = usePortfolioStore();
      const load = store.fetchPortfolio();
      net.answer("family_config:share-a", ok(DUMMY_FAMILY_CONFIG));
      await flush();
      vi.setSystemTime(AFTER);
      net.answer("data:share-a", shareAnswer(1000));
      await expect(load).resolves.toBeNull();

      expect(store.data).toBeNull();
      expect(store.familyConfig).toBeNull();
      expect(store.shareMode).toBe(true);
      expect(store.shareExpiresAt).toBe(EXPIRES);
      expect(store.loading).toBe(false);
    });

    it("publishes nothing when the answer itself carries an expiry already past", async () => {
      sessionStorage.setItem(SHARE_TOKEN_STORAGE_KEY, "share-a");
      const store = usePortfolioStore();
      vi.setSystemTime(AFTER);
      const load = store.fetchPortfolio();
      net.answer("family_config:share-a", ok(DUMMY_FAMILY_CONFIG));
      net.answer("data:share-a", shareAnswer(1000));
      await expect(load).resolves.toBeNull();
      expect(store.data).toBeNull();
    });

    it("publishes nothing on a reload whose answer reports the link already expired", async () => {
      sessionStorage.setItem(SHARE_TOKEN_STORAGE_KEY, "share-a");
      const store = usePortfolioStore();
      store.familyConfig = DUMMY_FAMILY_CONFIG; // held from an earlier load
      vi.setSystemTime(AFTER);
      const load = store.fetchPortfolio();
      net.answer("data:share-a", shareAnswer(1000));
      await expect(load).resolves.toBeNull();
      expect(store.data).toBeNull();
      expect(store.familyConfig).toBeNull();
      expect(store.shareExpiresAt).toBe(EXPIRES);
    });

    it("publishes nothing when the link expires while the family config is still loading", async () => {
      sessionStorage.setItem(SHARE_TOKEN_STORAGE_KEY, "share-a");
      sessionStorage.setItem(SHARE_EXPIRY_STORAGE_KEY, JSON.stringify({ token: "share-a", expiresAt: EXPIRES }));
      const store = usePortfolioStore();
      const load = store.fetchPortfolio();
      net.answer("data:share-a", shareAnswer(1000));
      await flush();
      vi.setSystemTime(AFTER);
      net.answer("family_config:share-a", ok(DUMMY_FAMILY_CONFIG));
      await expect(load).resolves.toBeNull();
      expect(store.data).toBeNull();
      expect(store.familyConfig).toBeNull();
      expect(hasFamilyConfig()).toBe(false);
    });

    it("drops income and a newly issued share link when the owner session expired meanwhile", async () => {
      localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-a");
      localStorage.setItem(SESSION_EXPIRY_STORAGE_KEY, JSON.stringify({ token: "owner-a", expiresAt: EXPIRES }));
      const store = usePortfolioStore();
      const income = store.fetchIncome();
      const issuing = store.issueShare();
      vi.setSystemTime(AFTER);
      net.answer("income:owner-a", ok({ income: [{ year: 2025, gross: 1 }] }));
      await expect(income).resolves.toBeNull();
      expect(store.income).toBeNull();
      net.answer("issue_share:owner-a", ok({ share_token: "share-synthetic", expires_at: "2099-01-01T00:00:00Z" }));
      await expect(issuing).rejects.toThrow("sign-in changed or expired");
      expect(store.issuedShare).toBeNull();
      expect(localStorage.getItem(SESSION_TOKEN_STORAGE_KEY)).toBeNull();
      expect(store.error).toBe("AUTH 401: session expired or invalid");
    });

    it("publishes as usual while the expiry is still ahead", async () => {
      localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-a");
      localStorage.setItem(SESSION_EXPIRY_STORAGE_KEY, JSON.stringify({ token: "owner-a", expiresAt: EXPIRES }));
      const store = usePortfolioStore();
      const load = store.fetchPortfolio();
      net.answer("family_config:owner-a", ok(DUMMY_FAMILY_CONFIG));
      net.answer("data:owner-a", ok(payloadFor(1000)));
      const data = await load;
      expect(data).toEqual(store.data);
      expect(data).not.toBeNull();
      expect(store.isSessionExpired()).toBe(false);
      expect(store.expireIfPast()).toBe(false);
    });
  });

  it("a fresh load asks for the family config again and publishes the new one", async () => {
    const store = await signedInWithData("owner-a", 1000);
    const oldConfig = store.familyConfig;
    const load = store.fetchPortfolio(undefined, { fresh: true });
    const newConfig = { ...DUMMY_FAMILY_CONFIG, birthDates: { ...DUMMY_FAMILY_CONFIG.birthDates } };
    net.answer("family_config:owner-a", ok(newConfig));
    net.answer("data:owner-a", ok(payloadFor(1100)));
    await load;
    expect(store.familyConfig).toEqual(newConfig);
    expect(store.familyConfig).not.toBe(oldConfig);
    expect(store.data.holdings.cashLike[0]["残高"]).toBe("1100");
  });

  it("reads the current expiry from the saved credentials", () => {
    const store = usePortfolioStore();
    expect(store.currentExpiresAt()).toBe("");
    expect(store.isSessionExpiryKnown()).toBe(false);

    sessionStorage.setItem(SHARE_TOKEN_STORAGE_KEY, "share-a");
    expect(store.currentExpiresAt()).toBe("");
    store.shareMode = true;
    store.shareExpiresAt = "2099-01-01T00:00:00Z";
    expect(store.currentExpiresAt()).toBe("2099-01-01T00:00:00Z"); // known on the page only
    sessionStorage.setItem(SHARE_EXPIRY_STORAGE_KEY, JSON.stringify({ token: "share-a", expiresAt: "2098-01-01T00:00:00Z" }));
    expect(store.currentExpiresAt()).toBe("2098-01-01T00:00:00Z");

    localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-a");
    expect(store.currentExpiresAt()).toBe(""); // the owner session wins
    expect(store.expireIfPast()).toBe(false);
    expect(store.expireSessionIfPast()).toBe(false);
  });

  it("drops a saved expiry together with its session", async () => {
    localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-a");
    localStorage.setItem(SESSION_EXPIRY_STORAGE_KEY, JSON.stringify({ token: "owner-a", expiresAt: "2099-01-01T00:00:00Z" }));
    const store = usePortfolioStore();
    net.answer("revoke_session:owner-a", ok({ ok: true }));
    await store.revokeSession();
    expect(localStorage.getItem(SESSION_EXPIRY_STORAGE_KEY)).toBeNull();

    // A sign-in without an expiry from the API leaves it unknown.
    net.answer("exchange_session:", ok({ session_token: "owner-b" }));
    await store.exchangeSession("google-id-token");
    expect(localStorage.getItem(SESSION_EXPIRY_STORAGE_KEY)).toBeNull();
    expect(store.isSessionExpiryKnown()).toBe(false);
  });

  it("expireShareIfPast defaults to the current time", () => {
    const store = usePortfolioStore();
    store.shareMode = true;
    store.shareExpiresAt = "2000-01-01T00:00:00Z";
    expect(store.expireShareIfPast()).toBe(true);
  });
});

describe("portfolio store: an auth refusal on any authenticated fetch ends the sign-in", () => {
  let net;

  beforeEach(() => {
    setActivePinia(createPinia());
    vi.unstubAllGlobals();
    vi.stubGlobal("localStorage", memoryStorage());
    vi.stubGlobal("sessionStorage", memoryStorage());
    net = controllableFetch();
    vi.stubGlobal("fetch", net.fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function signIn(token) {
    localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, token);
    localStorage.setItem(SESSION_EXPIRY_STORAGE_KEY, JSON.stringify({ token, expiresAt: "2099-01-01T00:00:00Z" }));
    return usePortfolioStore();
  }

  async function signedInWithData(token, yen) {
    const store = signIn(token);
    const load = store.fetchPortfolio();
    net.answer(`family_config:${token}`, ok(DUMMY_FAMILY_CONFIG));
    net.answer(`data:${token}`, ok(payloadFor(yen)));
    await load;
    expect(store.source).toBe("live");
    return store;
  }

  function expectOwnerSessionEnded(store, error) {
    expect(localStorage.getItem(SESSION_TOKEN_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(SESSION_EXPIRY_STORAGE_KEY)).toBeNull();
    expect(store.hasSession).toBe(false);
    expect(store.error).toBe(error);
    expect(store.data).toBeNull();
    expect(store.familyConfig).toBeNull();
    expect(store.income).toBeNull();
    expect(store.issuedShare).toBeNull();
    expect(getCurrentSessionKey()).toBe("");
  }

  it("ends the owner session when only the family config is refused", async () => {
    const store = signIn("owner-a");
    const load = store.fetchPortfolio();
    net.answer("data:owner-a", ok(payloadFor(1000)));
    net.answer("family_config:owner-a", ok({ status: 401, error: "session expired or invalid" }));
    expect(await load).toBeNull();
    expectOwnerSessionEnded(store, "AUTH 401: session expired or invalid");
    expect(store.loading).toBe(false);
  });

  it("ends the owner session when a fresh reload's family config is refused (403)", async () => {
    const store = await signedInWithData("owner-a", 1000);
    const load = store.fetchPortfolio(undefined, { fresh: true });
    net.answer("family_config:owner-a", ok({ status: 403, error: "forbidden email" }));
    net.answer("data:owner-a", ok(payloadFor(1000)));
    expect(await load).toBeNull();
    expectOwnerSessionEnded(store, "AUTH 403: forbidden email");
  });

  it("ends the owner session when the income load is refused", async () => {
    const store = await signedInWithData("owner-a", 1000);
    const load = store.fetchIncome();
    net.answer("income:owner-a", ok({ status: 401, error: "session expired or invalid" }));
    expect(await load).toBeNull();
    expectOwnerSessionEnded(store, "AUTH 401: session expired or invalid");
    expect(store.incomeLoading).toBe(false);
  });

  it("ends the owner session when issuing a share link is refused", async () => {
    const store = await signedInWithData("owner-a", 1000);
    const issue = store.issueShare();
    net.answer("issue_share:owner-a", ok({ status: 403, error: "forbidden email" }));
    await expect(issue).rejects.toThrow("AUTH 403: forbidden email");
    expectOwnerSessionEnded(store, "AUTH 403: forbidden email");
  });

  it("ends the owner session when revoking a share link is refused", async () => {
    const store = await signedInWithData("owner-a", 1000);
    store.issuedShare = { token: "share-z", expiresAt: "2099-01-01T00:00:00Z" };
    const revoke = store.revokeShare();
    net.answer("revoke_share:owner-a", ok({ status: 401 }));
    await expect(revoke).rejects.toThrow("AUTH 401: unauthorized");
    expectOwnerSessionEnded(store, "AUTH 401: unauthorized");
  });

  it("drops a share viewer's data when only the family config is refused", async () => {
    sessionStorage.setItem(SHARE_TOKEN_STORAGE_KEY, "share-a");
    const store = usePortfolioStore();
    const load = store.fetchPortfolio();
    net.answer("data:share-a", ok({ ...payloadFor(3000), _share: { expires_at: "2099-01-01T00:00:00Z" } }));
    net.answer("family_config:share-a", ok({ status: 401, error: "share session expired or invalid" }));
    expect(await load).toBeNull();
    expect(store.error).toBe("AUTH 401: share session expired or invalid");
    expect(store.data).toBeNull();
    expect(store.familyConfig).toBeNull();
    expect(store.shareMode).toBe(true);
  });

  it("drops a share viewer's data when the income load is refused", async () => {
    sessionStorage.setItem(SHARE_TOKEN_STORAGE_KEY, "share-a");
    const store = usePortfolioStore();
    const load = store.fetchPortfolio();
    net.answer("family_config:share-a", ok(DUMMY_FAMILY_CONFIG));
    net.answer("data:share-a", ok({ ...payloadFor(3000), _share: { expires_at: "2099-01-01T00:00:00Z" } }));
    await load;
    expect(store.source).toBe("live");

    const income = store.fetchIncome();
    net.answer("income:share-a", ok({ status: 401, error: "share session expired or invalid" }));
    expect(await income).toBeNull();
    expect(store.error).toBe("AUTH 401: share session expired or invalid");
    expect(store.data).toBeNull();
    expect(store.shareMode).toBe(true);
  });

  it("leaves a newer sign-in alone when a refusal for the old one arrives late", async () => {
    const store = await signedInWithData("owner-a", 1000);
    const oldIncome = store.fetchIncome();
    const oldIssue = store.issueShare();

    net.answer("exchange_session:", ok({ session_token: "owner-b", expires_at: "2099-01-01T00:00:00Z" }));
    await store.exchangeSession("google-id-token");
    const loadB = store.fetchPortfolio();
    net.answer("family_config:owner-b", ok(DUMMY_FAMILY_CONFIG));
    net.answer("data:owner-b", ok(payloadFor(2000)));
    await loadB;

    net.answer("income:owner-a", ok({ status: 401, error: "session expired or invalid" }));
    net.answer("issue_share:owner-a", ok({ status: 401, error: "session expired or invalid" }));
    expect(await oldIncome).toBeNull();
    await expect(oldIssue).rejects.toThrow("AUTH 401");

    expect(localStorage.getItem(SESSION_TOKEN_STORAGE_KEY)).toBe("owner-b");
    expect(store.hasSession).toBe(true);
    expect(store.error).toBe("");
    expect(store.data.holdings.cashLike[0]["残高"]).toBe("2000");
  });

  it("leaves a newer sign-in alone when another tab switched it before the refusal", async () => {
    const store = await signedInWithData("owner-a", 1000);
    const oldIncome = store.fetchIncome();
    localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, "owner-b");
    net.answer("income:owner-a", ok({ status: 401, error: "session expired or invalid" }));
    expect(await oldIncome).toBeNull();
    expect(localStorage.getItem(SESSION_TOKEN_STORAGE_KEY)).toBe("owner-b");
    expect(store.error).toBe("");
  });
});

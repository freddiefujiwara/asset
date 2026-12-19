// The owner-only write tools (share link issue / revoke) wired as App.vue
// wires them, on the real portfolio store: they never act for a
// share-link viewer, a signed-out page, an ended, switched or expired
// sign-in, or in hide-numbers mode, and never return the link itself.
// Synthetic data and mocked network only.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import {
  getCurrentSessionKey,
  OWNER_ONLY_ERROR,
  SESSION_EXPIRY_STORAGE_KEY,
  SESSION_TOKEN_STORAGE_KEY,
  SHARE_TOKEN_STORAGE_KEY,
  SIGN_IN_CHANGED_ERROR,
  usePortfolioStore,
} from "@/stores/portfolio";
import {
  HIDDEN_ERROR,
  SESSION_CHANGED_ERROR,
  SESSION_EXPIRED_ERROR,
  withPrivacyGuard,
  withSessionGuard,
} from "@/webmcp";
import { createAssetWebMcpWriteTools } from "@/webmcpWriteTools";

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

const ok = (payload) => ({ ok: true, status: 200, json: async () => payload });
const FUTURE = "2099-01-01T00:00:00Z";
const PAST = "2026-01-01T00:00:00Z";
const SHARE_SECRET = "share-secret-token";

function saveOwner(token, expiresAt = FUTURE) {
  localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, token);
  if (expiresAt) {
    localStorage.setItem(SESSION_EXPIRY_STORAGE_KEY, JSON.stringify({ token, expiresAt }));
  } else {
    localStorage.removeItem(SESSION_EXPIRY_STORAGE_KEY);
  }
}

function signInOwner(store, token = "owner-a", expiresAt = FUTURE) {
  saveOwner(token, expiresAt);
  store.hasSession = true;
  store.shareMode = false;
}

/** A fetch whose answers are released one by one by the test. */
function heldFetch() {
  const releases = [];
  const fetchMock = vi.fn(
    () =>
      new Promise((resolve) => {
        releases.push((json) => resolve(ok(json)));
      }),
  );
  return { fetchMock, release: (json) => releases.shift()(json) };
}

describe("asset WebMCP write tools", () => {
  let ui;
  let store;
  let tools;

  beforeEach(() => {
    setActivePinia(createPinia());
    vi.stubGlobal("localStorage", memoryStorage());
    vi.stubGlobal("sessionStorage", memoryStorage());
    ui = { privacyMode: false, privacySuspended: false };
    store = usePortfolioStore();
    // As App.vue registers them.
    const guarded = withSessionGuard(
      withPrivacyGuard(createAssetWebMcpWriteTools(store), () => ui.privacyMode && !ui.privacySuspended),
      getCurrentSessionKey,
      { isExpired: () => store.isSessionExpired() },
    );
    tools = new Map(guarded.map((tool) => [tool.name, tool]));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const issue = () => tools.get("issue_share_link").execute({});
  const revoke = () => tools.get("revoke_share_link").execute({});

  it("marks both tools as writes that cannot be undone", () => {
    for (const tool of createAssetWebMcpWriteTools(store)) {
      expect(tool.annotations).toEqual({ readOnlyHint: false, destructiveHint: true });
      expect(tool.description).toMatch(/cannot be undone/);
    }
  });

  it("does nothing when not signed in", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await issue()).toEqual({ error: SESSION_CHANGED_ERROR });
    // Also without the session guard in front.
    expect(await createAssetWebMcpWriteTools(store)[1].execute({})).toEqual({ error: SESSION_CHANGED_ERROR });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does nothing for a share-link viewer", async () => {
    sessionStorage.setItem(SHARE_TOKEN_STORAGE_KEY, "share-a");
    store.shareMode = true;
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await issue()).toEqual({ error: OWNER_ONLY_ERROR });
    expect(await revoke()).toEqual({ error: OWNER_ONLY_ERROR });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does nothing when the page still looks owned but only a share link is saved", async () => {
    sessionStorage.setItem(SHARE_TOKEN_STORAGE_KEY, "share-a");
    store.hasSession = true;
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await issue()).toEqual({ error: OWNER_ONLY_ERROR });
    expect(await revoke()).toEqual({ error: OWNER_ONLY_ERROR });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("stays silent in hide-numbers mode", async () => {
    signInOwner(store);
    ui.privacyMode = true;
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await issue()).toEqual({ error: HIDDEN_ERROR });
    expect(await revoke()).toEqual({ error: HIDDEN_ERROR });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not answer when hide-numbers mode is turned on during the call", async () => {
    signInOwner(store);
    const { fetchMock, release } = heldFetch();
    vi.stubGlobal("fetch", fetchMock);
    const pending = issue();
    ui.privacyMode = true;
    release({ share_token: SHARE_SECRET, expires_at: FUTURE });
    expect(await pending).toEqual({ error: HIDDEN_ERROR });
  });

  it("issues a link as the owner, shows it on the card and never returns it", async () => {
    signInOwner(store);
    const fetchMock = vi.fn(async () => ok({ share_token: SHARE_SECRET, expires_at: FUTURE }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await issue();
    expect(result).toMatchObject({ ok: true, expiresAt: FUTURE });
    expect(JSON.stringify(result)).not.toContain(SHARE_SECRET);
    expect(JSON.stringify(result)).not.toContain("owner-a");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const params = new URL(String(fetchMock.mock.calls[0][0])).searchParams;
    expect(params.get("action")).toBe("issue_share");
    expect(params.get("session_token")).toBe("owner-a");
    expect(store.issuedShare).toEqual({ token: SHARE_SECRET, expiresAt: FUTURE });
  });

  it("answers null when the API gives no expiry", async () => {
    signInOwner(store);
    vi.stubGlobal("fetch", vi.fn(async () => ok({ share_token: SHARE_SECRET })));
    expect((await issue()).expiresAt).toBeNull();
  });

  it("turns the link off as the owner and clears the card", async () => {
    signInOwner(store);
    store.issuedShare = { token: SHARE_SECRET, expiresAt: FUTURE };
    const fetchMock = vi.fn(async () => ok({ revoked: true }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await revoke()).toEqual({ ok: true, revoked: true });
    expect(new URL(String(fetchMock.mock.calls[0][0])).searchParams.get("action")).toBe("revoke_share");
    expect(store.issuedShare).toBeNull();
  });

  it("sends nothing once the session's saved expiry has passed", async () => {
    signInOwner(store, "owner-a", PAST);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await issue()).toEqual({ error: SESSION_EXPIRED_ERROR });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lets the API decide when the session's expiry is unknown, and ends a refused session", async () => {
    signInOwner(store, "owner-a", "");
    const fetchMock = vi.fn(async () => ok({ status: 401, error: "session expired or invalid" }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await issue()).toEqual({ error: SESSION_CHANGED_ERROR });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(store.issuedShare).toBeNull();
    expect(localStorage.getItem(SESSION_TOKEN_STORAGE_KEY)).toBeNull();
  });

  it("does not keep or return a link when the owner signs out during the request", async () => {
    signInOwner(store);
    const { fetchMock, release } = heldFetch();
    vi.stubGlobal("fetch", fetchMock);
    const pending = issue();
    const signingOut = store.revokeSession();
    release({ share_token: SHARE_SECRET, expires_at: FUTURE });
    release({ ok: true });
    await signingOut;
    expect(await pending).toEqual({ error: SESSION_CHANGED_ERROR });
    expect(store.issuedShare).toBeNull();
  });

  it("does not put the link on another account's card after a switch in another tab", async () => {
    signInOwner(store, "owner-a");
    const { fetchMock, release } = heldFetch();
    vi.stubGlobal("fetch", fetchMock);
    const pending = issue();
    saveOwner("owner-b");
    release({ share_token: SHARE_SECRET, expires_at: FUTURE });
    expect(await pending).toEqual({ error: SESSION_CHANGED_ERROR });
    expect(store.issuedShare).toBeNull();
  });

  it("does not touch another account's card when a revoke lands after a switch", async () => {
    signInOwner(store, "owner-a");
    const { fetchMock, release } = heldFetch();
    vi.stubGlobal("fetch", fetchMock);
    const pending = revoke();
    store.resetSessionData();
    signInOwner(store, "owner-b");
    store.issuedShare = { token: "link-of-b", expiresAt: FUTURE };
    release({ revoked: true });
    expect(await pending).toEqual({ error: SESSION_CHANGED_ERROR });
    expect(store.issuedShare).toEqual({ token: "link-of-b", expiresAt: FUTURE });
  });

  it("does not keep a link when the session expires during the request", async () => {
    signInOwner(store);
    const { fetchMock, release } = heldFetch();
    vi.stubGlobal("fetch", fetchMock);
    const pending = issue();
    saveOwner("owner-a", PAST);
    release({ share_token: SHARE_SECRET, expires_at: FUTURE });
    expect(await pending).toEqual({ error: SESSION_CHANGED_ERROR });
    expect(store.issuedShare).toBeNull();
    expect(localStorage.getItem(SESSION_TOKEN_STORAGE_KEY)).toBeNull();
  });

  it("does not clear the card when the session expires during a revoke", async () => {
    signInOwner(store);
    const { fetchMock, release } = heldFetch();
    vi.stubGlobal("fetch", fetchMock);
    const pending = revoke();
    saveOwner("owner-a", PAST);
    release({ revoked: true });
    expect(await pending).toEqual({ error: SESSION_CHANGED_ERROR });
    expect(localStorage.getItem(SESSION_TOKEN_STORAGE_KEY)).toBeNull();
  });

  it("reports an HTTP failure", async () => {
    signInOwner(store);
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) })));
    expect(await issue()).toEqual({ error: "Could not issue the share link: HTTP 500" });
    expect(await revoke()).toEqual({ error: "Could not turn off the share link: HTTP 500" });
  });

  it("reports a failure without a message", async () => {
    signInOwner(store);
    vi.spyOn(store, "issueShare").mockRejectedValue(undefined);
    expect(await issue()).toEqual({ error: "Could not issue the share link: request failed" });
  });
});

describe("portfolio store: owner check right before a tool's share request", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.stubGlobal("localStorage", memoryStorage());
    vi.stubGlobal("sessionStorage", memoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends nothing when the sign-in is not the one the tool started under", async () => {
    const store = usePortfolioStore();
    signInOwner(store, "owner-a");
    const ticket = store.ownerRequestTicket();
    store.resetSessionData();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(store.issueShare({ ticket })).rejects.toThrow(SIGN_IN_CHANGED_ERROR);
    saveOwner("owner-b");
    await expect(store.revokeShare({ ticket: { ...ticket, epoch: store.sessionEpoch } })).rejects.toThrow(
      SIGN_IN_CHANGED_ERROR,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends nothing when the sign-in has expired", async () => {
    const store = usePortfolioStore();
    signInOwner(store, "owner-a", PAST);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(store.issueShare({ ticket: store.ownerRequestTicket() })).rejects.toThrow(
      "AUTH 401: session expired or invalid",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends nothing for a share link", async () => {
    const store = usePortfolioStore();
    sessionStorage.setItem(SHARE_TOKEN_STORAGE_KEY, "share-a");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(store.revokeShare({ ticket: store.ownerRequestTicket() })).rejects.toThrow(OWNER_ONLY_ERROR);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not clear the card when a revoke lands after the sign-in ended", async () => {
    const store = usePortfolioStore();
    signInOwner(store, "owner-a");
    const { fetchMock, release } = heldFetch();
    vi.stubGlobal("fetch", fetchMock);
    const pending = store.revokeShare();
    store.resetSessionData();
    store.issuedShare = { token: "later", expiresAt: FUTURE };
    release({ revoked: true });
    await expect(pending).rejects.toThrow(SIGN_IN_CHANGED_ERROR);
    expect(store.issuedShare).toEqual({ token: "later", expiresAt: FUTURE });
  });
});

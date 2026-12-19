import { defineStore } from "pinia";
import { normalizePortfolio } from "@/domain/normalize";
import { normalizeIncomeRows } from "@/domain/income";
import { parseShareToken, shareSecondsLeft } from "@/domain/share";
import { resetFamilyConfig, setFamilyConfig } from "@/domain/familyConfig";
import { isStagingBuild } from "@/staging-banner.js";
import sampleApi from "@/mocks/sampleApi.json";
import sampleFamilyConfig from "@/mocks/sampleFamilyConfig.json";
import sampleIncome from "@/mocks/sampleIncome.json";

const API_URL =
  import.meta.env.VITE_GAS_ENDPOINT ??
  "https://script.google.com/macros/s/AKfycbxjQAp6rtSCUTz4T5J96_-zCs9Vrae-7uhZXY7ZIukOZP5fs_HIf44aOAfcN3XfPkis/exec";
// Storage keys are environment-scoped: localStorage is shared across
// the whole origin, so staging builds must never read or overwrite the
// production tokens (same pattern as tweet/alarm).
const storageKey = (base) => (isStagingBuild() ? `${base}:staging` : base);
export const SESSION_TOKEN_STORAGE_KEY = storageKey("asset-session-token");
const LEGACY_ID_TOKEN_STORAGE_KEY = "asset-google-id-token";
export const SHARE_TOKEN_STORAGE_KEY = storageKey("asset-share-token");
// Each saved credential's expiry is kept beside it as { token, expiresAt }
// and believed only for that same token (another tab may have replaced
// the token without it). A login saved before expiries were kept, or
// one the API gave no expiry for, has none: its expiry is unknown.
export const SESSION_EXPIRY_STORAGE_KEY = storageKey("asset-session-expiry");
export const SHARE_EXPIRY_STORAGE_KEY = storageKey("asset-share-expiry");
const SESSION_EXPIRED_AUTH_ERROR = "AUTH 401: session expired or invalid";
export const SIGN_IN_CHANGED_ERROR = "sign-in changed or expired during the share link request";
export const OWNER_ONLY_ERROR =
  "Only the owner, signed in with Google on this device, can manage share links (not a share-link viewer).";

function readExpiry(storage, key, token) {
  try {
    const record = JSON.parse(storage?.getItem(key) ?? "");
    return record?.token === token && typeof record.expiresAt === "string" ? record.expiresAt : "";
  } catch {
    return "";
  }
}

function writeExpiry(storage, key, token, expiresAt) {
  if (token && typeof expiresAt === "string" && expiresAt) {
    storage?.setItem(key, JSON.stringify({ token, expiresAt }));
  } else {
    storage?.removeItem(key);
  }
}

// Sign-in uses a 30-day owner session issued by the API in exchange for
// the (1-hour) Google ID token; the raw ID token is never stored.
function getSessionToken() {
  return globalThis.localStorage?.getItem(SESSION_TOKEN_STORAGE_KEY) ?? "";
}

// The session and its expiry are saved, restored and dropped together.
function setSessionToken(token, expiresAt = "") {
  if (token) {
    globalThis.localStorage?.setItem(SESSION_TOKEN_STORAGE_KEY, token);
  } else {
    globalThis.localStorage?.removeItem(SESSION_TOKEN_STORAGE_KEY);
  }
  writeExpiry(globalThis.localStorage, SESSION_EXPIRY_STORAGE_KEY, token, expiresAt);
}

function getSessionExpiresAt(sessionToken) {
  return readExpiry(globalThis.localStorage, SESSION_EXPIRY_STORAGE_KEY, sessionToken);
}

function getShareExpiresAt(shareToken) {
  return readExpiry(globalThis.sessionStorage, SHARE_EXPIRY_STORAGE_KEY, shareToken);
}

function setShareExpiresAt(shareToken, expiresAt) {
  writeExpiry(globalThis.sessionStorage, SHARE_EXPIRY_STORAGE_KEY, shareToken, expiresAt);
}

function clearLegacyIdToken() {
  globalThis.localStorage?.removeItem(LEGACY_ID_TOKEN_STORAGE_KEY);
}

function getShareToken() {
  const fromHash = parseShareToken(globalThis.location?.hash ?? "");
  if (fromHash) {
    globalThis.sessionStorage?.setItem(SHARE_TOKEN_STORAGE_KEY, fromHash);
    return fromHash;
  }
  return globalThis.sessionStorage?.getItem(SHARE_TOKEN_STORAGE_KEY) ?? "";
}

// Identifies the credentials a load runs under: the owner session
// when there is one (it wins over a share token, as in fetchPortfolio),
// otherwise the share token. "" means signed out. Data loaded under
// one key must never be published or handed out under another.
function sessionKeyFor(sessionToken, shareToken) {
  if (sessionToken) {
    return `session:${sessionToken}`;
  }
  return shareToken ? `share:${shareToken}` : "";
}

export function getCurrentSessionKey() {
  return sessionKeyFor(getSessionToken(), getShareToken());
}

// The API answers a refused sign-in or share link with { status: 401 }
// or { status: 403 } (and an error text) in an HTTP 200 body.
function authRefusal(json) {
  if (json?.status === 401 || json?.status === 403) {
    return `AUTH ${json.status}: ${json.error ?? "unauthorized"}`;
  }
  return "";
}

function buildApiUrlWithSession(sessionToken, scope) {
  /* v8 ignore start -- defensive: the only caller passes a non-empty token */
  if (!sessionToken) {
    return API_URL;
  }
  /* v8 ignore stop */

  const url = new URL(API_URL);
  url.searchParams.set("session_token", sessionToken);
  url.searchParams.set("scope", scope);
  return url.toString();
}

function buildApiUrlWithShare(shareToken, scope) {
  const url = new URL(API_URL);
  url.searchParams.set("share_token", shareToken);
  url.searchParams.set("scope", scope);
  return url.toString();
}

function buildApiUrl(scope) {
  const url = new URL(API_URL);
  url.searchParams.set("scope", scope);
  return url.toString();
}

// The API sits behind a Google redirect, and mobile Safari in
// particular drops the request now and then ("Load failed"). A
// dropped request says nothing about the credentials or the data,
// so retry a few times before treating the load as failed. Only
// network-level rejections are retried: an HTTP response (even an
// error one) is a definitive answer from the server.
const FETCH_RETRY_DELAYS_MS = [300, 900];

async function fetchWithRetry(url) {
  let lastError;
  for (let attempt = 0; attempt <= FETCH_RETRY_DELAYS_MS.length; attempt += 1) {
    try {
      return await fetch(url);
    } catch (error) {
      lastError = error;
      if (attempt < FETCH_RETRY_DELAYS_MS.length) {
        await new Promise((resolve) => {
          setTimeout(resolve, FETCH_RETRY_DELAYS_MS[attempt]);
        });
      }
    }
  }
  throw lastError;
}

function buildActionUrl(action, { idToken = "", sessionToken = "", shareToken = "" } = {}) {
  const url = new URL(API_URL);
  url.searchParams.set("action", action);
  if (idToken) {
    url.searchParams.set("id_token", idToken);
  }
  if (sessionToken) {
    url.searchParams.set("session_token", sessionToken);
  }
  if (shareToken) {
    url.searchParams.set("share_token", shareToken);
  }
  return url.toString();
}

export const usePortfolioStore = defineStore("portfolio", {
  state: () => ({
    data: null,
    loading: false,
    error: "",
    source: "",
    rawResponse: null,
    shareMode: false,
    shareExpiresAt: "",
    hasSession: false,
    issuedShare: null,
    familyConfig: null,
    income: null,
    incomeLoading: false,
    dataScope: "",
    // Bumped whenever the sign-in ends or changes; a load that
    // started under an older epoch never writes its result.
    sessionEpoch: 0,
    // The session key (see sessionKeyFor) the current data was loaded under.
    dataSessionKey: "",
  }),
  actions: {
    // Forget everything loaded for the current sign-in (data, income,
    // family config, issued share link) and invalidate loads still in
    // flight. Called on sign-out, sign-in, account switch and expiry.
    resetSessionData() {
      this.sessionEpoch += 1;
      this.data = null;
      this.rawResponse = null;
      this.source = "";
      this.dataScope = "";
      this.dataSessionKey = "";
      this.loading = false;
      this.income = null;
      this.incomeLoading = false;
      this.familyConfig = null;
      resetFamilyConfig();
      this.issuedShare = null;
      this.shareExpiresAt = "";
    },

    // True when a share link is open and the expiry the API gave for
    // it has passed.
    isShareExpired(nowMs = Date.now()) {
      return this.shareMode && shareSecondsLeft(this.shareExpiresAt, nowMs) === 0;
    },

    // The expiry of the credentials in use now: the owner session's
    // (saved with it at sign-in), else the share link's (saved with it
    // when the API reported it). "" when unknown.
    currentExpiresAt() {
      const sessionToken = getSessionToken();
      if (sessionToken) {
        return getSessionExpiresAt(sessionToken);
      }
      const shareToken = getShareToken();
      if (!shareToken) {
        return "";
      }
      return getShareExpiresAt(shareToken) || (this.shareMode ? this.shareExpiresAt : "");
    },

    // Whether the page knows when the current sign-in ends. When it
    // does not (a login saved before expiries were kept, or no expiry
    // from the API), WebMCP tools must not answer from loaded data and
    // ask the API afresh instead (see webmcpTools).
    isSessionExpiryKnown(nowMs = Date.now()) {
      return shareSecondsLeft(this.currentExpiresAt(), nowMs) !== null;
    },

    // True when the known expiry of the current sign-in has passed.
    isSessionExpired(nowMs = Date.now()) {
      return shareSecondsLeft(this.currentExpiresAt(), nowMs) === 0;
    },

    // End the owner session: forget it (and its expiry) and everything
    // loaded under it. The screen's AUTH watcher then signs out.
    endOwnerSession(authError) {
      this.resetSessionData();
      setSessionToken("");
      this.hasSession = false;
      this.error = authError;
    },

    // The API refused the credentials an authenticated fetch (portfolio,
    // family config, income, share link issue or revoke) ran under.
    // When they are still the current ones, end them the same way
    // whichever fetch it was: an owner session is forgotten (with its
    // expiry) and the screen signs out; a share link's data is dropped
    // and the screen shows the expired notice. Everything loaded under
    // them goes too. A refusal for credentials that have already been
    // replaced or ended changes nothing. Returns whether it ended them.
    endRefusedSignIn(authError, { sessionToken = "", shareToken = "", epoch = this.sessionEpoch } = {}) {
      if (this.sessionEpoch !== epoch || getCurrentSessionKey() !== sessionKeyFor(sessionToken, shareToken)) {
        return false;
      }
      if (sessionToken) {
        this.endOwnerSession(authError);
      } else {
        this.resetSessionData();
        this.error = authError;
      }
      return true;
    },

    // End the owner session once its saved expiry has passed, the same
    // way as when the API refuses it.
    expireSessionIfPast(nowMs = Date.now()) {
      if (!getSessionToken() || !this.isSessionExpired(nowMs)) {
        return false;
      }
      this.endOwnerSession(SESSION_EXPIRED_AUTH_ERROR);
      return true;
    },

    // Called right before any fetched data is written to state (and by
    // the screen's timer): ends whichever sign-in has expired.
    expireIfPast(nowMs = Date.now()) {
      if (this.expireSessionIfPast(nowMs)) {
        return true;
      }
      if (!this.shareMode || getSessionToken()) {
        return false;
      }
      // Bring a saved expiry back for the open link before checking it.
      this.shareExpiresAt = this.currentExpiresAt();
      return this.expireShareIfPast(nowMs);
    },

    // Drop the share viewer's data once the link's expiry has passed,
    // so the screen moves to the expired notice instead of keeping
    // numbers from a link that is no longer valid.
    expireShareIfPast(nowMs = Date.now()) {
      if (!this.isShareExpired(nowMs)) {
        return false;
      }
      const expiresAt = this.shareExpiresAt;
      this.resetSessionData();
      this.shareExpiresAt = expiresAt;
      return true;
    },

    // Drop data that was loaded under other credentials than the
    // current ones (e.g. another tab signed in or out).
    ensureCurrentSession() {
      if (this.data && this.dataSessionKey !== getCurrentSessionKey()) {
        this.resetSessionData();
      }
    },

    // The first load uses the recent scope (mfcf rows for the
    // latest two months plus the monthly living-cost aggregates),
    // which is all the home screen needs. Screens that need every
    // mfcf row (cash flow, FIRE simulator) call ensureFullData()
    // to upgrade. Once full data is held, later fetches keep the
    // full scope instead of silently downgrading.
    //
    // Resolves to the data it published from the API, or null when it
    // published none (already loading, refused, stale, expired, failed
    // or sample data). `fresh` also reloads the family config, so that
    // nothing in the answer comes from an earlier load (WebMCP tools
    // use it when the sign-in's expiry is unknown).
    async fetchPortfolio(scope = this.dataScope === "full" ? "full" : "recent", { fresh = false } = {}) {
      if (this.loading) {
        return null;
      }
      if (this.error.startsWith("CORS blocked")) {
        return null;
      }

      this.loading = true;
      this.error = "";
      clearLegacyIdToken();
      const sessionToken = getSessionToken();
      const shareToken = sessionToken ? "" : getShareToken();
      // Tag this load with the sign-in it started under. If the
      // sign-in ends or changes before the answer arrives, the answer
      // is dropped instead of being published under the new one.
      const epoch = this.sessionEpoch;
      const sessionKey = sessionKeyFor(sessionToken, shareToken);
      const isStale = () => {
        if (this.sessionEpoch !== epoch) {
          return true;
        }
        if (getCurrentSessionKey() !== sessionKey) {
          // The credentials changed without going through the store
          // (another tab): what is loaded belongs to the old ones.
          this.resetSessionData();
          return true;
        }
        // The sign-in expired while this was loading.
        return this.expireIfPast();
      };
      this.shareMode = Boolean(shareToken);
      this.hasSession = Boolean(sessionToken);
      // Restore the saved expiry with the share link it belongs to.
      this.shareExpiresAt = shareToken ? getShareExpiresAt(shareToken) : "";
      // A restored sign-in whose saved expiry has passed is ended
      // without asking the API.
      if (this.expireIfPast()) {
        return null;
      }
      const apiUrl = sessionToken
        ? buildApiUrlWithSession(sessionToken, scope)
        : shareToken
          ? buildApiUrlWithShare(shareToken, scope)
          : buildApiUrl(scope);
      // Start the family config load in parallel with the main
      // fetch: it only needs the credentials, and each API call
      // carries seconds of fixed cost, so running them in series
      // doubled the wait. The invariant further down (the config
      // must be ready before data is published) is kept by
      // awaiting this promise before the data assignment. The
      // promise never rejects; it resolves to the error instead,
      // so paths that never await it (auth failure, mock fallback)
      // do not leave an unhandled rejection behind.
      const familyConfigPromise = this.familyConfig && !fresh
        ? null
        : this.fetchFamilyConfig({ sessionToken, shareToken, epoch, replace: fresh }).then(
            () => null,
            (error) => error,
          );
      try {
        const response = await fetchWithRetry(apiUrl);
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const json = await response.json();
        if (isStale()) {
          return null;
        }
        const refusal = authRefusal(json);
        if (refusal) {
          // The API refused the sign-in or share link: it is over.
          // An owner session is dropped (with its expiry) so the shell
          // returns to the Google sign-in gate.
          this.endRefusedSignIn(refusal, { sessionToken, shareToken, epoch });
          return null;
        }
        // Save the link's expiry with it, so a reload restores it.
        const shareExpiresAt = json?._share?.expires_at;
        if (shareToken && typeof shareExpiresAt === "string" && shareExpiresAt) {
          setShareExpiresAt(shareToken, shareExpiresAt);
          this.shareExpiresAt = shareExpiresAt;
        }

        // The family config (owner suffixes, birth dates, FIRE
        // assumptions) is served by the API only to authenticated
        // callers and is required before any view may compute with
        // it. It must be loaded BEFORE this.data is assigned: views
        // react to the data assignment immediately and their
        // computations read the config synchronously, so publishing
        // the data first lets a view render while the config is
        // still in flight and throw. If the config cannot be
        // loaded, fall back to the error state rather than
        // rendering numbers from wrong assumptions.
        // On a scope upgrade the config is already loaded; the
        // load-before-data invariant only binds the first load.
        if (familyConfigPromise) {
          const configError = await familyConfigPromise;
          // A refused family config already ended the sign-in (see
          // fetchFamilyConfig), which makes this load stale.
          if (isStale()) {
            return null;
          }
          if (configError) {
            this.error = configError?.message ?? "family config load failed";
            this.data = null;
            this.source = "";
            this.rawResponse = null;
            return null;
          }
        }

        // Last check right before publishing (nothing is awaited
        // between here and the assignments): the sign-in is still the
        // same one and has not expired.
        if (isStale()) {
          return null;
        }
        this.rawResponse = json;
        const payload = json?.data ?? json;
        this.dataScope = payload?.mfcfScope ?? scope;
        const data = normalizePortfolio(payload);
        this.data = data;
        this.dataSessionKey = sessionKey;
        this.source = "live";
        return data;
      } catch (error) {
        const message = error?.message ?? "unknown error";
        if (isStale()) {
          return null;
        }

        if (shareToken) {
          // Never show sample data to a share-link viewer.
          this.error = message;
          this.data = null;
          this.source = "";
          this.rawResponse = null;
          return null;
        }

        const isCorsError = message.toLowerCase().includes("failed to fetch");
        if (sessionToken && isCorsError) {
          this.error = "CORS blocked API request. Ensure GAS doGet returns Access-Control-Allow-Origin.";
          this.data = null;
          this.source = "";
          this.rawResponse = null;
          return null;
        }

        if (sessionToken && message.toLowerCase().includes("load failed")) {
          // Safari's network-failure message, after the retries
          // above already ran. The session is not at fault and the
          // sample data would only mislead, so report a plain
          // communication failure and let the next update press
          // try again (unlike the terminal CORS state above).
          this.error = "通信に失敗しました。ネットワークの状態を確認して、もう一度「更新」を押してください。";
          this.data = null;
          this.source = "";
          this.rawResponse = null;
          return null;
        }

        this.error = `${message} (fallback to mock)`;
        this.rawResponse = sampleApi;
        this.data = normalizePortfolio(sampleApi);
        this.dataSessionKey = sessionKey;
        this.dataScope = "full";
        this.source = "mock";
        setFamilyConfig(sampleFamilyConfig);
        this.familyConfig = sampleFamilyConfig;
        this.income = normalizeIncomeRows(sampleIncome);
        return null;
      } finally {
        // A reset since the start already cleared the flag, and a
        // newer load may own it now.
        if (this.sessionEpoch === epoch) {
          this.loading = false;
        }
      }
    },

    // Upgrade a recent-scope dataset to the full mfcf history.
    // Called by the screens that need every row (cash flow, FIRE
    // simulator) when they are shown.
    async ensureFullData() {
      if (this.dataScope === "recent" && this.source === "live" && !this.loading) {
        await this.fetchPortfolio("full");
      }
    },

    // Fetch the family config with the same credentials that just
    // authenticated the portfolio data (owner session or share
    // token). Throws on any failure; the caller decides the state.
    // `replace` publishes the answer over a config already held (a
    // fresh load for a sign-in whose expiry is unknown).
    async fetchFamilyConfig({ sessionToken = "", shareToken = "", epoch = this.sessionEpoch, replace = false } = {}) {
      const response = await fetchWithRetry(
        buildActionUrl("family_config", { sessionToken, shareToken }),
      );
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const json = await response.json();
      const refusal = authRefusal(json);
      if (refusal) {
        // Refused on its own (the portfolio fetch may have succeeded):
        // end the sign-in all the same.
        this.endRefusedSignIn(refusal, { sessionToken, shareToken, epoch });
        throw new Error(refusal);
      }
      if (!json || !Array.isArray(json.ownerRules) || !json.birthDates) {
        throw new Error("family config response is invalid");
      }
      // The sign-in ended, changed or expired while this was loading:
      // the config belongs to the old one and must not be published.
      if (
        this.sessionEpoch !== epoch ||
        getCurrentSessionKey() !== sessionKeyFor(sessionToken, shareToken) ||
        this.expireIfPast()
      ) {
        throw new Error("sign-in changed or expired while loading the family config");
      }
      // A load that finishes after another path already published
      // a config (e.g. the mock fallback) must not overwrite it.
      if (this.familyConfig && !replace) {
        return this.familyConfig;
      }
      setFamilyConfig(json);
      this.familyConfig = json;
      return json;
    },

    // Fetch the yearly income history (withholding slips) with the
    // same credentials as the portfolio data (owner session or
    // share token). Any failure simply leaves the section hidden
    // instead of breaking the screen that asked.
    async fetchIncome() {
      if (this.income) {
        return this.income;
      }
      const sessionToken = getSessionToken();
      const shareToken = getShareToken();
      if (!sessionToken && !shareToken) {
        return null;
      }
      const epoch = this.sessionEpoch;
      const sessionKey = sessionKeyFor(sessionToken, shareToken);
      this.incomeLoading = true;
      try {
        const response = await fetch(buildActionUrl("income", { sessionToken, shareToken }));
        if (!response.ok) {
          return null;
        }
        const json = await response.json();
        const refusal = authRefusal(json);
        if (refusal) {
          // A refused income load ends the sign-in like any other.
          this.endRefusedSignIn(refusal, { sessionToken, shareToken, epoch });
          return null;
        }
        if (!Array.isArray(json?.income)) {
          return null;
        }
        // Loaded for a sign-in that has since ended, changed or expired.
        if (this.sessionEpoch !== epoch || getCurrentSessionKey() !== sessionKey || this.expireIfPast()) {
          return null;
        }
        this.income = normalizeIncomeRows(json);
        return this.income;
      } catch {
        return null;
      } finally {
        if (this.sessionEpoch === epoch) {
          this.incomeLoading = false;
        }
      }
    },

    // Exchange a fresh Google ID token for a 30-day owner session and
    // store it. Returns the session token, or "" when the exchange was
    // rejected (the error is surfaced via this.error like other AUTH
    // failures).
    async exchangeSession(idToken) {
      const response = await fetch(buildActionUrl("exchange_session", { idToken }));
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const json = await response.json();
      if (json && (json.status === 401 || json.status === 403)) {
        this.error = `AUTH ${json.status}: ${json.error ?? "unauthorized"}`;
        return "";
      }
      if (!json?.session_token) {
        return "";
      }
      // A new sign-in: nothing loaded before it (another account, a
      // share link, sample data) may carry over. The session's expiry
      // is saved with it; without one from the API it stays unknown.
      this.resetSessionData();
      setSessionToken(json.session_token, json.expires_at);
      this.hasSession = true;
      return json.session_token;
    },

    // Revoke the stored owner session (logout). Best effort: the local
    // copy is dropped even when the API call fails.
    async revokeSession() {
      const sessionToken = getSessionToken();
      this.resetSessionData();
      setSessionToken("");
      this.hasSession = false;
      if (!sessionToken) {
        return;
      }
      try {
        await fetch(buildActionUrl("revoke_session", { sessionToken }));
      } catch {
        // Logout must not fail on a network error.
      }
    },

    // The sign-in a WebMCP write tool starts under: the session epoch
    // and the session key (see sessionKeyFor).
    ownerRequestTicket() {
      return { epoch: this.sessionEpoch, sessionKey: getCurrentSessionKey() };
    },

    // Right before an owner-only share request made for a WebMCP tool:
    // the owner session (never a share link) must still be the one
    // saved on this device, the sign-in the tool started under
    // (`ticket`, from ownerRequestTicket) and not expired. Throws
    // otherwise, so nothing is sent. Nothing is awaited between this
    // check and the request.
    checkOwnerRequest(ticket) {
      if (this.expireIfPast()) {
        throw new Error(SESSION_EXPIRED_AUTH_ERROR);
      }
      if (!getSessionToken()) {
        throw new Error(OWNER_ONLY_ERROR);
      }
      if (this.sessionEpoch !== ticket.epoch || getCurrentSessionKey() !== ticket.sessionKey) {
        throw new Error(SIGN_IN_CHANGED_ERROR);
      }
    },

    // `ticket` (WebMCP tools): see checkOwnerRequest.
    async issueShare({ ticket } = {}) {
      if (ticket) {
        this.checkOwnerRequest(ticket);
      }
      const epoch = this.sessionEpoch;
      const sessionToken = getSessionToken();
      const sessionKey = sessionKeyFor(sessionToken, "");
      const response = await fetch(buildActionUrl("issue_share", { sessionToken }));
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const json = await response.json();
      const refusal = authRefusal(json);
      if (refusal) {
        this.endRefusedSignIn(refusal, { sessionToken, epoch });
        throw new Error(refusal);
      }
      // Signed out, switched (here or in another tab) or expired while
      // the link was being issued.
      if (this.sessionEpoch !== epoch || getCurrentSessionKey() !== sessionKey || this.expireIfPast()) {
        throw new Error(SIGN_IN_CHANGED_ERROR);
      }
      this.issuedShare = { token: json.share_token, expiresAt: json.expires_at };
      return this.issuedShare;
    },

    // `ticket` (WebMCP tools): see checkOwnerRequest.
    async revokeShare({ ticket } = {}) {
      if (ticket) {
        this.checkOwnerRequest(ticket);
      }
      const epoch = this.sessionEpoch;
      const sessionToken = getSessionToken();
      const sessionKey = sessionKeyFor(sessionToken, "");
      const response = await fetch(buildActionUrl("revoke_share", { sessionToken }));
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const json = await response.json();
      const refusal = authRefusal(json);
      if (refusal) {
        this.endRefusedSignIn(refusal, { sessionToken, epoch });
        throw new Error(refusal);
      }
      // The card of a sign-in that ended, changed or expired meanwhile
      // is not touched (ending it already cleared its link).
      if (this.sessionEpoch !== epoch || getCurrentSessionKey() !== sessionKey || this.expireIfPast()) {
        throw new Error(SIGN_IN_CHANGED_ERROR);
      }
      this.issuedShare = null;
    },
  },
});

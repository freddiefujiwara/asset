// WebMCP tools for the asset dashboard: read-only views of what the
// balance sheet and cash flow pages already show, built from the
// portfolio store (same sign-in / share token, same fetch). Nothing here
// writes data, and sample (mock) data is never returned as if it were real.
import { filterHoldingsByOwner, OWNER_FILTERS, summarizeByCategory } from "@/domain/assetOwners";
import { filterCashFlow, getExpenseType } from "@/domain/cashFlow";
import { assetAmountYen, assetDisplayName } from "@/domain/family";
import { dailyChangeYen } from "@/domain/format";
import { riskAssetSummary } from "@/domain/holdings";
import { toNumber, toPercent } from "@/domain/parse";

const READ_ONLY = { readOnlyHint: true };
const OWNER_IDS = OWNER_FILTERS.map((owner) => owner.id);
const HOLDING_CATEGORIES = ["cashLike", "stocks", "funds", "pensions", "crypto", "points", "liabilitiesDetail"];
const EXPENSE_TYPES = ["fixed", "variable", "exclude"];
const NOT_LOADED_ERROR = "No asset data. Sign in (or open a valid share link) first.";
const LOADING_ERROR = "Asset data is still loading. Try again in a moment.";
const MAX_TEXT = 80;

/** Integer in [min, max]; anything else falls back to the default. */
export function clampInt(value, fallback, min, max) {
  const num = Number(value);
  if (!Number.isInteger(num)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, num));
}

const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);
const trimText = (value) => {
  const text = typeof value === "string" ? value : "";
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text;
};
const optionalNumber = (row, key) => (row && key in row ? toNumber(row[key]) : null);

/**
 * Make sure live data is in the store, reusing the store's own fetch.
 * `full` upgrades a recent-scope load to every cash flow row.
 */
async function loadData(store, { full = false } = {}) {
  // Data loaded under other credentials than the current ones is
  // dropped (and reloaded) rather than handed out.
  store.ensureCurrentSession();
  if (!store.isSessionExpiryKnown()) {
    // The page cannot tell whether this sign-in is still valid (a login
    // saved before expiries were kept, or no expiry from the API), so
    // never answer from what is already loaded: ask the API afresh
    // (it checks the sign-in) and answer only with that answer. A
    // refusal ends the sign-in in the store.
    const fresh = store.loading ? null : await store.fetchPortfolio(full ? "full" : undefined, { fresh: true });
    if (fresh) {
      return { data: fresh };
    }
    return { error: store.loading ? LOADING_ERROR : NOT_LOADED_ERROR };
  }
  if (!store.data && !store.loading) {
    await store.fetchPortfolio();
  }
  if (full && store.data && !store.loading) {
    await store.ensureFullData();
  }
  if (store.loading) {
    return { error: LOADING_ERROR };
  }
  if (!store.data || store.source !== "live") {
    return { error: NOT_LOADED_ERROR };
  }
  return { data: store.data };
}

function balanceSheet(data, owner) {
  const holdings = filterHoldingsByOwner(data.holdings, owner);
  const cards = summarizeByCategory(holdings);
  const assetsYen = cards.filter((card) => !card.isLiability).reduce((sum, card) => sum + card.amountYen, 0);
  const liabilitiesYen = cards.filter((card) => card.isLiability).reduce((sum, card) => sum + card.amountYen, 0);
  const risk = riskAssetSummary(holdings);
  return {
    owner,
    totals: { assetsYen, liabilitiesYen, netWorthYen: assetsYen - liabilitiesYen },
    categories: cards.map((card) => ({
      category: card.key,
      title: card.title,
      isLiability: card.isLiability,
      amountYen: card.amountYen,
      count: card.count,
    })),
    riskAssets: {
      totalYen: risk.totalYen,
      dailyChangeYen: risk.dailyMoveTotal,
      profitYen: risk.totalProfitYen,
      profitRatePct: risk.totalProfitRatePct,
    },
  };
}

function holdingRow(row) {
  return {
    name: trimText(assetDisplayName(row)),
    code: trimText(row?.["銘柄コード"]),
    amountYen: assetAmountYen(row),
    profitYen: optionalNumber(row, "評価損益"),
    profitRatePct: row && "評価損益率" in row ? toPercent(row["評価損益率"]) : null,
    dailyChangeYen: dailyChangeYen(row),
    institution: trimText(row?.["保有金融機関"]),
  };
}

/** Build the WebMCP tool list for the portfolio store. */
export function createAssetWebMcpTools(store) {
  return [
    {
      name: "get_balance_sheet",
      description:
        "Get the balance sheet in JPY: total assets, liabilities and net worth, the amount and count per category (cash, stocks, funds, pensions, crypto, points, liabilities), and the risk-asset total with daily change and unrealized profit. Optionally for one household member.",
      inputSchema: {
        type: "object",
        properties: {
          owner: { type: "string", enum: OWNER_IDS, description: "Whose assets: all (default), me, wife or daughter.", default: "all" },
        },
      },
      annotations: READ_ONLY,
      async execute(input = {}) {
        const { data, error } = await loadData(store);
        if (error) return { error };
        return balanceSheet(data, pick(input.owner, OWNER_IDS, "all"));
      },
    },
    {
      name: "list_holdings",
      description:
        "List the holdings in one category (cashLike, stocks, funds, pensions, crypto, points or liabilitiesDetail) with name, amount in JPY, unrealized profit, daily change and institution, largest first.",
      inputSchema: {
        type: "object",
        properties: {
          category: { type: "string", enum: HOLDING_CATEGORIES, description: "Which category to list." },
          owner: { type: "string", enum: OWNER_IDS, description: "Whose holdings: all (default), me, wife or daughter.", default: "all" },
          limit: { type: "integer", description: "How many rows to return (default 20).", minimum: 1, maximum: 100, default: 20 },
        },
        required: ["category"],
      },
      annotations: READ_ONLY,
      async execute(input = {}) {
        if (!HOLDING_CATEGORIES.includes(input.category)) {
          return { error: `category must be one of: ${HOLDING_CATEGORIES.join(", ")}` };
        }
        const { data, error } = await loadData(store);
        if (error) return { error };
        const owner = pick(input.owner, OWNER_IDS, "all");
        const rows = filterHoldingsByOwner(data.holdings, owner)[input.category] ?? [];
        const items = rows.map(holdingRow).sort((a, b) => b.amountYen - a.amountYen);
        return {
          category: input.category,
          owner,
          total: items.length,
          totalYen: items.reduce((sum, item) => sum + item.amountYen, 0),
          items: items.slice(0, clampInt(input.limit, 20, 1, 100)),
        };
      },
    },
    {
      name: "get_monthly_cash_flow",
      description:
        "Get monthly cash flow totals in JPY, newest month first: income, fixed costs, variable costs, special expenses and net (income minus all three).",
      inputSchema: {
        type: "object",
        properties: {
          months: { type: "integer", description: "How many most recent months to return (default 12).", minimum: 1, maximum: 60, default: 12 },
        },
      },
      annotations: READ_ONLY,
      async execute(input = {}) {
        const { data, error } = await loadData(store);
        if (error) return { error };
        const months = clampInt(input.months, 12, 1, 60);
        return {
          months: data.cashFlowMonthly
            .slice(-months)
            .reverse()
            .map((row) => ({
              month: row.month,
              incomeYen: row.income,
              fixedYen: row.fixed,
              variableYen: row.variable,
              specialYen: row.special,
              netYen: row.income - row.fixed - row.variable - row.special,
            })),
        };
      },
    },
    {
      name: "list_transactions",
      description:
        "List cash flow transactions (date, amount in JPY, negative for spending, name, category, type: income, fixed, variable or exclude), newest first. Filter by month, text, expense type and transfers. Names come from bank and card statements.",
      inputSchema: {
        type: "object",
        properties: {
          month: { type: "string", pattern: "^\\d{4}-\\d{2}$", description: "Only this month, as YYYY-MM." },
          search: { type: "string", maxLength: 50, description: "Only rows whose name or category contains this text." },
          type: { type: "string", enum: EXPENSE_TYPES, description: "Only fixed costs, variable costs, or rows excluded from living costs." },
          include_transfers: { type: "boolean", description: "Include transfers between own accounts (default false).", default: false },
          limit: { type: "integer", description: "How many rows to return (default 20).", minimum: 1, maximum: 100, default: 20 },
        },
      },
      annotations: { readOnlyHint: true, untrustedContentHint: true },
      async execute(input = {}) {
        const { data, error } = await loadData(store, { full: true });
        if (error) return { error };
        const month = typeof input.month === "string" && /^\d{4}-\d{2}$/.test(input.month) ? input.month : "";
        const search = typeof input.search === "string" ? input.search.trim() : "";
        const rows = filterCashFlow(data.cashFlow, {
          month,
          search,
          type: pick(input.type, EXPENSE_TYPES, ""),
          includeTransfers: input.include_transfers === true,
        });
        const sorted = [...rows].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
        const items = sorted.slice(0, clampInt(input.limit, 20, 1, 100)).map((row) => ({
          date: row.date,
          amountYen: row.amount,
          name: trimText(row.name),
          category: row.category,
          type: row.amount < 0 ? getExpenseType(row) : "income",
          isTransfer: row.isTransfer,
        }));
        return { total: rows.length, items };
      },
    },
  ];
}

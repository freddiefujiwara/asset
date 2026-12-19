import { describe, expect, it, vi } from "vitest";
import { clampInt, createAssetWebMcpTools } from "@/webmcpTools";
import { registerWebMcpTools } from "@/webmcp";
import { normalizePortfolio } from "@/domain/normalize";

const payload = {
  details__portfolio_det_depo__t0: [
    { "種類・名称": "普通預金", "残高": "800,000", "保有金融機関": "銀行A" },
    { "種類・名称": "普通預金@spouse.test", "残高": "200,000", "保有金融機関": "銀行B" },
  ],
  details__portfolio_det_eq__t0: [
    { "銘柄コード": "1111", "銘柄名": "サンプル工業", "評価額": "700,000", "評価損益": "100,000", "評価損益率": "16.7%", "前日比": "5,000", "保有金融機関": "証券A" },
  ],
  details__portfolio_det_mf__t0: [
    { "銘柄名": "全世界ファンド", "評価額": "900,000", "評価損益": "300,000", "評価損益率": "50", "前日比": "-2,000", "保有金融機関": "証券A" },
    { "銘柄名": "x".repeat(120), "評価額": "100,000", "保有金融機関": "証券B" },
  ],
  "details__liability_det__t0-liability": [
    { "種類": "住宅ローン", "名称・説明": "住宅ローン", "残高": "300,000", "保有金融機関": "銀行A" },
  ],
  mfcf: [
    { date: "2026-11-25", amount: 400000, name: "給与", category: "収入/給与", is_transfer: false },
    { date: "2026-11-10", amount: -8000, name: "電気代", category: "水道・光熱費/電気代", is_transfer: false },
    { date: "2026-12-02", amount: -3000, name: "書店", category: "趣味・娯楽/本", is_transfer: false },
    { date: "2026-12-03", amount: -50000, name: "口座振替", category: "未分類", is_transfer: true },
  ],
  cashFlowMonthly: [
    { month: "2026-11", income: 400000, fixed: 8000, variable: 0, special: 0 },
    { month: "2026-12", income: 0, fixed: 0, variable: 3000, special: 1000 },
  ],
};

function liveStore(overrides = {}) {
  return {
    data: normalizePortfolio(payload),
    loading: false,
    source: "live",
    dataScope: "full",
    fetchPortfolio: vi.fn(async () => {}),
    ensureFullData: vi.fn(async () => {}),
    ensureCurrentSession: vi.fn(),
    isSessionExpiryKnown: vi.fn(() => true),
    ...overrides,
  };
}

const toolByName = (store, name) => createAssetWebMcpTools(store).find((tool) => tool.name === name);

describe("asset WebMCP tools", () => {
  it("defines 4 read-only tools with schemas", () => {
    const tools = createAssetWebMcpTools(liveStore());
    expect(tools.map((tool) => tool.name)).toEqual([
      "get_balance_sheet",
      "list_holdings",
      "get_monthly_cash_flow",
      "list_transactions",
    ]);
    for (const tool of tools) {
      expect(tool.annotations.readOnlyHint).toBe(true);
      expect(tool.inputSchema.type).toBe("object");
    }
    expect(tools[3].annotations.untrustedContentHint).toBe(true);
  });

  it("registers all tools with a fake modelContext and unregisters on abort", () => {
    const registerTool = vi.fn();
    const controller = registerWebMcpTools(createAssetWebMcpTools(liveStore()), {
      scope: { navigator: { modelContext: { registerTool } } },
    });
    expect(registerTool).toHaveBeenCalledTimes(4);
    controller.abort();
    expect(registerTool.mock.calls[3][1].signal.aborted).toBe(true);
  });

  it("clamps integer inputs", () => {
    expect(clampInt(undefined, 20, 1, 100)).toBe(20);
    expect(clampInt(2.5, 20, 1, 100)).toBe(20);
    expect(clampInt(-3, 20, 1, 100)).toBe(1);
    expect(clampInt(1000, 20, 1, 100)).toBe(100);
  });

  it("get_balance_sheet totals every category", async () => {
    const result = await toolByName(liveStore(), "get_balance_sheet").execute({});
    expect(result.owner).toBe("all");
    expect(result.totals).toEqual({ assetsYen: 2700000, liabilitiesYen: 300000, netWorthYen: 2400000 });
    expect(result.categories.find((c) => c.category === "funds")).toEqual({
      category: "funds", title: "投資信託", isLiability: false, amountYen: 1000000, count: 2,
    });
    expect(result.riskAssets).toMatchObject({ totalYen: 1700000, dailyChangeYen: 3000, profitYen: 400000 });
  });

  it("get_balance_sheet filters by owner and ignores unknown owners", async () => {
    const tool = toolByName(liveStore(), "get_balance_sheet");
    const wife = await tool.execute({ owner: "wife" });
    expect(wife.totals).toEqual({ assetsYen: 200000, liabilitiesYen: 0, netWorthYen: 200000 });
    expect((await tool.execute({ owner: "nobody" })).owner).toBe("all");
    expect((await tool.execute()).owner).toBe("all");
  });

  it("list_holdings lists one category, largest first, with trimmed names", async () => {
    const tool = toolByName(liveStore(), "list_holdings");
    const funds = await tool.execute({ category: "funds" });
    expect(funds.total).toBe(2);
    expect(funds.totalYen).toBe(1000000);
    expect(funds.items[0]).toEqual({
      name: "全世界ファンド", code: "", amountYen: 900000, profitYen: 300000, profitRatePct: 50, dailyChangeYen: -2000, institution: "証券A",
    });
    expect(funds.items[1].name).toHaveLength(81);
    expect(funds.items[1].profitYen).toBeNull();
    expect(funds.items[1].dailyChangeYen).toBeNull();
    expect(funds.items[1].profitRatePct).toBeNull();
    const stocks = await tool.execute({ category: "stocks", limit: 1 });
    expect(stocks.items[0]).toMatchObject({ code: "1111", dailyChangeYen: 5000, profitRatePct: 16.7 });
    const mine = await tool.execute({ category: "cashLike", owner: "me" });
    expect(mine.items.map((i) => i.amountYen)).toEqual([800000]);
    expect(await tool.execute({ category: "nope" })).toEqual({ error: expect.stringContaining("category must be one of") });
    expect((await tool.execute()).error).toMatch(/category/);
  });

  it("get_monthly_cash_flow returns the newest months first", async () => {
    const tool = toolByName(liveStore(), "get_monthly_cash_flow");
    expect(await tool.execute({ months: 1 })).toEqual({
      months: [{ month: "2026-12", incomeYen: 0, fixedYen: 0, variableYen: 3000, specialYen: 1000, netYen: -4000 }],
    });
    expect((await tool.execute()).months).toHaveLength(2);
  });

  it("list_transactions filters and upgrades to full data", async () => {
    const store = liveStore();
    const tool = toolByName(store, "list_transactions");
    const all = await tool.execute({});
    expect(store.ensureFullData).toHaveBeenCalled();
    expect(all.total).toBe(3);
    expect(all.items[0]).toEqual({
      date: "2026-12-02", amountYen: -3000, name: "書店", category: "趣味・娯楽/本", type: "variable", isTransfer: false,
    });
    expect(all.items.map((i) => i.type)).toEqual(["variable", "income", "fixed"]);
    const withTransfers = await tool.execute({ include_transfers: true, month: "2026-12", limit: 1 });
    expect(withTransfers.total).toBe(2);
    expect(withTransfers.items).toHaveLength(1);
    const fixed = await tool.execute({ type: "fixed", search: " 電気 " });
    expect(fixed.items.map((i) => i.name)).toEqual(["電気代"]);
    const badMonth = await tool.execute({ month: "December", type: "bogus" });
    expect(badMonth.total).toBe(3);
  });

  it("fetches when nothing is loaded", async () => {
    const store = liveStore({ data: null, source: "" });
    store.fetchPortfolio.mockImplementation(async () => {
      store.data = normalizePortfolio(payload);
      store.source = "live";
    });
    const result = await toolByName(store, "get_monthly_cash_flow").execute({});
    expect(store.fetchPortfolio).toHaveBeenCalledTimes(1);
    expect(result.months).toHaveLength(2);
  });

  it("returns an error instead of sample data, when signed out, or while loading", async () => {
    const mock = liveStore({ source: "mock" });
    expect(await toolByName(mock, "get_balance_sheet").execute({})).toEqual({
      error: "No asset data. Sign in (or open a valid share link) first.",
    });
    const signedOut = liveStore({ data: null, source: "" });
    for (const tool of createAssetWebMcpTools(signedOut)) {
      expect((await tool.execute({ category: "stocks" })).error).toMatch(/Sign in/);
    }
    expect(signedOut.ensureFullData).not.toHaveBeenCalled();
    const loading = liveStore({ data: null, loading: true });
    expect(await toolByName(loading, "list_transactions").execute({})).toEqual({
      error: "Asset data is still loading. Try again in a moment.",
    });
    expect(loading.fetchPortfolio).not.toHaveBeenCalled();
  });

  it("asks the API afresh, and answers only with that answer, when the sign-in's expiry is unknown", async () => {
    const fresh = normalizePortfolio({ ...payload, cashFlowMonthly: payload.cashFlowMonthly.slice(0, 1) });
    // Data already loaded (two months) must not be what is answered.
    const store = liveStore({ isSessionExpiryKnown: vi.fn(() => false), fetchPortfolio: vi.fn(async () => fresh) });
    const result = await toolByName(store, "get_monthly_cash_flow").execute({});
    expect(result.months.map((m) => m.month)).toEqual(["2026-11"]);
    expect(store.fetchPortfolio).toHaveBeenCalledWith(undefined, { fresh: true });

    await toolByName(store, "list_transactions").execute({});
    expect(store.fetchPortfolio).toHaveBeenLastCalledWith("full", { fresh: true });
    expect(store.ensureFullData).not.toHaveBeenCalled();
  });

  it("answers with an error when the fresh request publishes nothing", async () => {
    const refused = liveStore({ isSessionExpiryKnown: vi.fn(() => false), fetchPortfolio: vi.fn(async () => null) });
    expect(await toolByName(refused, "get_balance_sheet").execute({})).toEqual({
      error: "No asset data. Sign in (or open a valid share link) first.",
    });

    const busy = liveStore({ isSessionExpiryKnown: vi.fn(() => false), loading: true });
    expect(await toolByName(busy, "get_balance_sheet").execute({})).toEqual({
      error: "Asset data is still loading. Try again in a moment.",
    });
    expect(busy.fetchPortfolio).not.toHaveBeenCalled();
  });
});

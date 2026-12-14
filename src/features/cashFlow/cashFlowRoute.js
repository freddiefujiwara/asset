// キャッシュフローの状態（タブ・月・絞り込み・並び順）は URL が正本。
// 月次: /cash-flow/YYYYMM、年次: /cash-flow/yearly/YYYY、
// 明細: /cash-flow/detail/YYYYMM/filter/sort（月が「すべて」は all、
// 年単位の絞り込みは YYYY）。
// filter は + でつないだトークン列（t:種別、l:大カテゴリ、s:小カテゴリ、
// q:検索語、x:振替を含めない）。何も無ければ all。
// sort は <キー>-<向き>（例 date-desc）。値の中の記号は percent-encode する。
// P/L のアコーディオンの開閉は末尾の /open/<区分キー> で表す。明細の URL
// にも引き継ぎ、「月次に戻る」やブラウザの戻るで同じ開閉状態に戻れる。
const SORT_KEYS = ["date", "amount", "name", "category", "isTransfer"];
const TYPE_FILTERS = ["fixed", "variable", "exclude"];
export const PL_SECTIONS = ["income", "fixed", "variable", "special"];

const safeDecode = (value) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const monthKeyToParam = (month) => (month ? month.replace("-", "") : "all");
const monthParamToKey = (param) => {
  if (/^\d{6}$/.test(param ?? "")) {
    return `${param.slice(0, 4)}-${param.slice(4)}`;
  }
  // 年単位の絞り込み（年次からのジャンプ）は "YYYY" のままキーにする
  return /^\d{4}$/.test(param ?? "") ? param : "";
};

function parseFilterSegment(segment) {
  const filters = { type: "", large: "", small: "", search: "", includeTransfers: true };
  if (!segment || segment === "all") {
    return filters;
  }
  segment.split("+").forEach((token) => {
    if (token === "x") {
      filters.includeTransfers = false;
      return;
    }
    const sep = token.indexOf(":");
    if (sep < 1) {
      return;
    }
    const key = token.slice(0, sep);
    const value = safeDecode(token.slice(sep + 1));
    if (key === "t") {
      filters.type = TYPE_FILTERS.includes(value) ? value : "";
    } else if (key === "l") {
      filters.large = value;
    } else if (key === "s") {
      filters.small = value;
    } else if (key === "q") {
      filters.search = value;
    }
  });
  return filters;
}

function buildFilterSegment({ type, large, small, search, includeTransfers }) {
  const tokens = [];
  if (type) tokens.push(`t:${encodeURIComponent(type)}`);
  if (large) tokens.push(`l:${encodeURIComponent(large)}`);
  if (small) tokens.push(`s:${encodeURIComponent(small)}`);
  if (search) tokens.push(`q:${encodeURIComponent(search)}`);
  if (!includeTransfers) tokens.push("x");
  return tokens.length ? tokens.join("+") : "all";
}

function parseSortSegment(segment) {
  const sep = (segment ?? "").lastIndexOf("-");
  const key = sep > 0 ? segment.slice(0, sep) : "";
  const order = sep > 0 ? segment.slice(sep + 1) : "";
  return {
    key: SORT_KEYS.includes(key) ? key : "date",
    order: order === "asc" ? "asc" : "desc",
  };
}

// route.fullPath の先頭（? や # の前）が、まだ encode されたままのパス。
const encodedPathOf = (fullPath) => (fullPath ?? "").split(/[?#]/)[0];
// # の前まで（パス＋クエリ）。URL を比べるために使う。
export const pathAndQueryOf = (fullPath) => (fullPath ?? "").split("#")[0];

// 末尾の /open/<区分> セグメントを取り出す。残りのセグメントと、
// 開いている区分（区分名が不正なら閉じた状態として扱う）を返す。
function splitOpenSegments(segments) {
  if (segments.length >= 2 && segments[segments.length - 2] === "open") {
    const value = segments[segments.length - 1];
    return {
      rest: segments.slice(0, -2),
      open: PL_SECTIONS.includes(value) ? value : "",
    };
  }
  return { rest: segments, open: "" };
}

export function parseCashFlowPath(fullPath) {
  const rawSegments = encodedPathOf(fullPath).split("/").filter((part) => part.length > 0);
  if (rawSegments[0] !== "cash-flow") {
    return null;
  }
  const { rest: segments, open } = splitOpenSegments(rawSegments);
  if (segments.length === 1) {
    return { tab: "monthly", month: "", open };
  }
  if (segments.length === 2 && segments[1] === "yearly") {
    return { tab: "yearly", year: "", open };
  }
  if (segments.length === 3 && segments[1] === "yearly" && /^\d{4}$/.test(segments[2] ?? "")) {
    return { tab: "yearly", year: segments[2], open };
  }
  if (segments.length === 2 && segments[1] === "detail") {
    // /cash-flow/detail は明細の入口。素の明細（全月・絞り込みなし）として
    // 読み、URL は正規形（/detail/all/all/date-desc）へ寄せる。
    return { tab: "detail", month: "", filters: parseFilterSegment("all"), sort: parseSortSegment(""), open };
  }
  if (segments.length === 2) {
    return { tab: "monthly", month: monthParamToKey(segments[1]), open };
  }
  if (segments.length === 5 && segments[1] === "detail") {
    return {
      tab: "detail",
      month: monthParamToKey(segments[2]),
      filters: parseFilterSegment(segments[3]),
      sort: parseSortSegment(segments[4]),
      open,
    };
  }
  return null;
}

export function buildCashFlowPath({ tab, month, year = "", filters, sortKey, sortOrder, open = "" }) {
  const suffix = PL_SECTIONS.includes(open) ? `/open/${open}` : "";
  if (tab === "yearly") {
    return `${year ? `/cash-flow/yearly/${year}` : "/cash-flow/yearly"}${suffix}`;
  }
  if (tab === "detail") {
    return `/cash-flow/detail/${monthKeyToParam(month)}/${buildFilterSegment(filters)}/${sortKey}-${sortOrder}${suffix}`;
  }
  return `${month ? `/cash-flow/${monthKeyToParam(month)}` : "/cash-flow"}${suffix}`;
}

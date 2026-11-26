import { marketPrefixFor } from "../domain/market-code";
import { fetchTextOnce, fetchTextWithRetry } from "../net/http";
import type { HoldingCurrency, StockHolding } from "../domain/models";

/**
 * Live quote service based on Tencent's public quote API (qt.gtimg.cn).
 *
 * - No API key required, supports A-share / HK / US mixed batch queries.
 * - FX rates (USD→CNY, HKD→CNY) come from the same API via `wh` codes,
 *   fetched in the same batched request as the stock quotes.
 * - Response is GBK-encoded `v_<code>="..."` lines, fields separated by `~`.
 *   Field indices: [1]=name [3]=current price [31]=change [32]=change%
 * - Obsidian's requestUrl bypasses browser CORS restrictions; GBK content
 *   is decoded manually via TextDecoder("gbk").
 *
 * Symbol → Tencent code + currency rules (first char disambiguates market):
 *   A-share 6-digit → prefix by segment table in `market-code.ts`
 *     沪 60/68/90 + 11/50/51/52/56/58 (ETF/LOF/转债) → sh, CNY
 *     深 00/30/20/39 + 12/15/16/18 (ETF/LOF/转债)   → sz, CNY
 *     北 43/83/87/88/92                              → bj, CNY
 *   5-digit all-numeric → hk<code> (HK), HKD
 *   Otherwise (letters) → us<code> (US), USD
 */

const QUOTE_API = "https://qt.gtimg.cn/q=";

/** FX quote codes: CNY per 1 unit of the foreign currency */
const FX_CODES: Partial<Record<HoldingCurrency, string>> = {
  USD: "whUSDCNY",
  HKD: "whHKDCNY",
};

export interface ResolvedSymbol {
  /** Tencent quote code, e.g. "sh600036" */
  code: string;
  /** Native trading currency */
  currency: HoldingCurrency;
}

/** Resolve a user-entered stock symbol to a Tencent quote code + currency */
export function resolveSymbol(symbol: string): ResolvedSymbol | null {
  const s = symbol.trim().toUpperCase();
  if (!s) return null;

  // Pure digits → A-share / HK
  if (/^\d+$/.test(s)) {
    if (s.length === 5) return { code: `hk${s}`, currency: "HKD" };
    if (s.length !== 6) return null;
    const prefix = marketPrefixFor(s);
    return prefix ? { code: `${prefix}${s}`, currency: "CNY" } : null;
  }

  // Letters → US ticker
  if (/^[A-Z][A-Z0-9.\-]*$/.test(s)) return { code: `us${s}`, currency: "USD" };

  return null;
}

/** Resolve a user-entered stock symbol to a Tencent quote code (legacy) */
export function toTencentCode(symbol: string): string | null {
  return resolveSymbol(symbol)?.code ?? null;
}

export interface QuoteResult {
  /** Tencent code, e.g. "sh600036" */
  code: string;
  /** Stock name, e.g. "招商银行" */
  name: string;
  /** Current price (native currency) */
  price: number;
  /** Day change percent */
  changePercent: number;
  /** Native trading currency */
  currency: HoldingCurrency;
  /** FX rate to CNY (CNY per 1 unit of currency); 1 for A-shares */
  fxRate: number;
}

export interface QuotesBundle {
  /** symbol → quote result */
  quotes: Map<string, QuoteResult>;
}

/**
 * Fetch live quotes + FX rates for the holdings (one batched request).
 * The request includes whUSDCNY/whHKDCNY when any non-A-share holding exists.
 */
export async function fetchQuotes(
  holdings: StockHolding[],
): Promise<QuotesBundle> {
  const quotes = new Map<string, QuoteResult>();

  // symbol → resolved code (deduplicated)
  const resolvedByCode = new Map<string, { symbol: string; res: ResolvedSymbol }>();
  const neededCurrencies = new Set<HoldingCurrency>();
  for (const h of holdings) {
    if (!h.symbol) continue;
    const res = resolveSymbol(h.symbol);
    if (!res) continue;
    resolvedByCode.set(res.code, { symbol: h.symbol, res });
    if (res.currency !== "CNY") neededCurrencies.add(res.currency);
  }
  if (resolvedByCode.size === 0) return { quotes };

  // Append FX codes to the same batched request
  const fxCodeToCurrency = new Map<string, HoldingCurrency>();
  for (const cur of neededCurrencies) {
    const fxCode = FX_CODES[cur];
    if (fxCode) fxCodeToCurrency.set(fxCode, cur);
  }

  const codes = [
    ...Array.from(resolvedByCode.keys()),
    ...Array.from(fxCodeToCurrency.keys()),
  ];
  const text = await fetchTextWithRetry(`${QUOTE_API}${codes.join(",")}`);
  if (text === null) return { quotes };

  const parsed = parseQuotePayload(text, new Set(fxCodeToCurrency.keys()));

  for (const quote of parsed.quotes) {
    const entry = resolvedByCode.get(quote.code);
    if (!entry) continue;

    const fxCode = FX_CODES[entry.res.currency];
    quotes.set(entry.symbol, {
      code: quote.code,
      name: quote.name,
      price: quote.price,
      changePercent: quote.changePercent,
      currency: entry.res.currency,
      // A-share → 1; others fall back to 1 if the FX line was missing
      fxRate:
        entry.res.currency === "CNY"
          ? 1
          : fxCode
            ? (parsed.fxRates.get(fxCode) ?? 1)
            : 1,
    });
  }

  return { quotes };
}

export interface ParsedQuote {
  /** Tencent quote code, e.g. "sh600036" */
  code: string;
  name: string;
  price: number;
  /** Day change percent; 0 when the field is missing or unparsable */
  changePercent: number;
}

export interface ParsedQuotePayload {
  /** Stock lines in response order (FX lines excluded) */
  quotes: ParsedQuote[];
  /** FX code (e.g. "whUSDCNY") → rate in CNY */
  fxRates: Map<string, number>;
}

/**
 * Parse the batched Tencent quote payload. Pure: no network, no symbol table.
 *
 * Response shape: `v_sh600036="1~招商银行~600036~40.86~...";` — `~`-separated,
 * [1] name, [3] price, [32] change percent. FX lines (`v_whUSDCNY=...`) carry
 * only ~22 fields, so `fxCodes` must be resolved before the ≥33-field stock
 * guard; unknown short lines are dropped rather than mistaken for stocks.
 */
export function parseQuotePayload(
  text: string,
  fxCodes: ReadonlySet<string> = new Set(),
): ParsedQuotePayload {
  const quotes: ParsedQuote[] = [];
  const fxRates = new Map<string, number>();
  const stockLines: Array<{ code: string; fields: string[] }> = [];

  const lineRe = /v_([a-zA-Z0-9]+)="([^"]*)"/g;
  let match: RegExpExecArray | null;
  while ((match = lineRe.exec(text)) !== null) {
    const code = match[1];
    const fields = match[2].split("~");
    if (fields.length < 4) continue;

    const name = fields[1]?.trim() ?? "";
    const price = parseFloat(fields[3]);
    if (!name || isNaN(price) || price <= 0) continue;

    if (fxCodes.has(code)) {
      fxRates.set(code, price);
      continue;
    }

    stockLines.push({ code, fields });
  }

  for (const { code, fields } of stockLines) {
    if (fields.length < 33) continue;
    const changePercent = parseFloat(fields[32]);
    quotes.push({
      code,
      name: fields[1]?.trim() ?? "",
      price: parseFloat(fields[3]),
      changePercent: isNaN(changePercent) ? 0 : changePercent,
    });
  }

  return { quotes, fxRates };
}

export interface SymbolLookup {
  /** Stock name, e.g. "招商银行" */
  name: string;
  /** Native trading currency */
  currency: HoldingCurrency;
  /** Latest price in native currency */
  price: number;
}

/**
 * Fetch the display name, currency and latest price for a symbol.
 * Used to auto-fill forms (holdings / accumulation plans).
 * Returns null when the symbol cannot be resolved or the API has no data.
 */
export async function fetchQuoteName(symbol: string): Promise<SymbolLookup | null> {
  const res = resolveSymbol(symbol);
  if (!res) return null;
  const text = await fetchTextOnce(`${QUOTE_API}${res.code}`);
  const m = text?.match(/="([^"]*)"/);
  if (!m) return null;
  const fields = m[1].split("~");
  const name = fields[1]?.trim();
  const price = parseFloat(fields[3]);
  return name && !isNaN(price) && price > 0
    ? { name, currency: res.currency, price }
    : null;
}

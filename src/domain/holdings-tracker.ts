/**
 * 持仓股票跟踪的纯计算层（不依赖 obsidian）：
 * 把 StockHolding 映射成卡片表格行，并计算价格口径的持有收益率。
 *
 * 收益率 = (现价 − 成本价) / 成本价 × 100%，不含分红与手续费。
 * 现价 / 成本价都是原币每股价格，币种相同，所以收益率不需要汇率换算。
 */

import type { HoldingCurrency, StockHolding } from "./models";

export type HoldingTrackerMarket = "CN" | "HK" | "US";

export interface HoldingTrackerRow {
  id: string;
  name: string;
  symbol: string;
  currency: HoldingCurrency;
  /** Latest quote price (native currency) */
  price?: number;
  /** Per-share diluted cost (native currency); may be ≤ 0 */
  costPrice?: number;
  /** Shares held; used for the holding P/L on recovered-cost rows */
  shares: number;
  /** Floating P/L in native currency; undefined when price or cost is missing */
  holdingPnl?: number;
  /** Cost price ≤ 0: return % is not applicable, the card shows "recovered" */
  costRecovered: boolean;
  /** Price-only holding return in percent; null when price or cost is missing or cost ≤ 0 */
  returnPct: number | null;
  /** ISO timestamp of the last successful quote refresh */
  quoteTime?: string;
}

export interface HoldingTrackerGroup {
  market: HoldingTrackerMarket;
  rows: HoldingTrackerRow[];
}

/** Fixed display order: A-share → HK → US */
const MARKET_ORDER: HoldingTrackerMarket[] = ["CN", "HK", "US"];

/** Trading currency is the market discriminator used by the quote service */
export function holdingTrackerMarketOf(
  currency: HoldingCurrency,
): HoldingTrackerMarket {
  if (currency === "HKD") return "HK";
  if (currency === "USD") return "US";
  return "CN";
}

/** Price return in percent; null when either side is missing or invalid */
export function holdingReturnPct(
  price: number | undefined,
  costPrice: number | undefined,
): number | null {
  if (price === undefined || costPrice === undefined) return null;
  if (!Number.isFinite(price) || !Number.isFinite(costPrice)) return null;
  if (price <= 0 || costPrice <= 0) return null;
  return ((price - costPrice) / costPrice) * 100;
}

/**
 * Build sorted card rows:
 *   1) positive-cost rows with a live price: by holding return desc
 *   2) recovered rows (cost ≤ 0): by holding P/L desc
 *   3) missing cost / missing price: keep the store's market-value order
 * Equal values keep the store order (Array.prototype.sort is stable).
 */
export function buildHoldingTrackerRows(
  holdings: StockHolding[],
): HoldingTrackerRow[] {
  const rows = holdings.map((h): HoldingTrackerRow => {
    const price = h.price !== undefined && h.price > 0 ? h.price : undefined;
    const costPrice =
      h.costPrice !== undefined && Number.isFinite(h.costPrice)
        ? h.costPrice
        : undefined;
    const shares = h.shares ?? 0;
    const costRecovered = costPrice !== undefined && costPrice <= 0;
    const holdingPnl =
      price !== undefined && costPrice !== undefined
        ? (price - costPrice) * shares
        : undefined;
    return {
      id: h.id,
      name: h.name,
      symbol: h.symbol,
      currency: h.currency ?? "CNY",
      price,
      costPrice,
      shares,
      holdingPnl,
      costRecovered,
      returnPct: holdingReturnPct(price, costPrice),
      quoteTime: h.quoteTime,
    };
  });

  rows.sort((a, b) => {
    // 1) 正成本且有现价：按收益率降序
    if (a.returnPct !== null && b.returnPct !== null) {
      return b.returnPct - a.returnPct;
    }
    if (a.returnPct !== null) return -1;
    if (b.returnPct !== null) return 1;

    // 2) 已回本（摊薄成本 ≤ 0）：按持仓盈亏金额降序
    if (a.costRecovered && b.costRecovered) {
      if (a.holdingPnl === undefined && b.holdingPnl === undefined) return 0;
      if (a.holdingPnl === undefined) return 1;
      if (b.holdingPnl === undefined) return -1;
      return b.holdingPnl - a.holdingPnl;
    }
    if (a.costRecovered) return -1;
    if (b.costRecovered) return 1;

    // 3) 未填成本 / 缺现价：保持 store 的市值顺序
    return 0;
  });

  return rows;
}

/**
 * Split already-sorted rows into A-share / HK / US groups. Empty markets are
 * omitted so a two-market portfolio doesn't render an empty third table.
 * Filtering preserves the per-market return order from `buildHoldingTrackerRows`.
 */
export function groupHoldingTrackerRows(
  rows: HoldingTrackerRow[],
): HoldingTrackerGroup[] {
  return MARKET_ORDER.map((market) => ({
    market,
    rows: rows.filter(
      (row) => holdingTrackerMarketOf(row.currency) === market,
    ),
  })).filter((group) => group.rows.length > 0);
}

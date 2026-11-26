/**
 * Pure valuation math for stock holdings.
 *
 * Kept free of Obsidian (and of the repository) so it can be unit-tested
 * directly and reused wherever a market value is needed. The repository
 * exposes thin delegates for the UI's convenience, but the arithmetic —
 * including the `roundAmount` boundary — lives here.
 */

import type { HoldingCurrency, StockHolding } from "./models";
import { roundAmount } from "../shared/money";

/**
 * Convert an amount between holding currencies via the CNY fxRate.
 * fxRate is CNY per 1 unit of `from`; cross rates (e.g. HKD→USD) go via CNY.
 *
 * The app's display currency is always CNY, which is the direction this
 * single-rate contract handles exactly. Converting CNY → foreign or
 * foreign → foreign is only an approximation (it reuses the holding's own
 * rate as the target's); do not rely on it for a real third-currency view.
 */
export function convertCurrency(
  amount: number,
  from: HoldingCurrency,
  to: HoldingCurrency,
  fxRate: number,
): number {
  if (from === to) return amount;
  const safeRate = fxRate > 0 ? fxRate : 1;
  const inCny = from === "CNY" ? amount : amount * safeRate;
  if (to === "CNY") return inCny;
  // to !== CNY: divide by its rate vs CNY — approximate with the same rate
  // when converting from CNY (only used for display toggling)
  return inCny / safeRate;
}

/**
 * Native market value: shares × price (falls back to the stored amount before
 * the first quote refresh).
 */
export function holdingNativeValue(h: StockHolding): number {
  return (h.shares ?? 0) > 0 && (h.price ?? 0) > 0
    ? h.shares * (h.price ?? 0)
    : h.amount;
}

/**
 * Unrounded market value in the display currency. Used for display columns and
 * portfolio weights, where the ratio is computed before rounding.
 */
export function holdingDisplayValue(
  h: StockHolding,
  displayCurrency: HoldingCurrency = "CNY",
): number {
  return convertCurrency(
    holdingNativeValue(h),
    h.currency ?? "CNY",
    displayCurrency,
    h.fxRate ?? 1,
  );
}

/**
 * Market value rounded to 2 decimals — float multiplication of prices such as
 * 1290.88 leaves artifacts (60671.36000000001) that would otherwise leak into
 * totals and the Markdown file.
 */
export function holdingMarketValue(
  h: StockHolding,
  displayCurrency: HoldingCurrency = "CNY",
): number {
  return roundAmount(holdingDisplayValue(h, displayCurrency));
}

/** Sum of every holding's market value in the given display currency. */
export function totalHoldingValue(
  holdings: readonly StockHolding[],
  displayCurrency: HoldingCurrency = "CNY",
): number {
  return holdings.reduce(
    (sum, h) => sum + holdingMarketValue(h, displayCurrency),
    0,
  );
}

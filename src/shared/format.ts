/**
 * Locale-aware display formatting.
 *
 * These helpers are presentation, not domain math: `formatCurrencyCompact`
 * changes its output with the active locale, while `formatCurrency` and
 * `formatPercent` stay locale-neutral. Numeric rounding lives in
 * `shared/money.ts` and must not be mixed back in here.
 */

import { getLocale } from "../i18n";

/** Format number as currency string (Chinese Yuan) */
export function formatCurrency(amount: number): string {
  return amount.toLocaleString("zh-CN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
}

/**
 * Format currency in compact mode for large amounts.
 * - Chinese (zh): amounts >= 100000 displayed as "xx万"
 * - English (en): amounts >= 100000 displayed as "xxk"
 * @param amount - The amount to format
 * @param threshold - The threshold for compact display (default: 100000)
 * @returns Formatted string
 */
export function formatCurrencyCompact(
  amount: number,
  threshold: number = 100000,
): string {
  const locale = getLocale();
  const absAmount = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";

  if (absAmount >= threshold) {
    if (locale === "zh") {
      // Chinese: display as "xx万" (10000 units)
      const wan = absAmount / 10000;
      // Use 2 decimal places if needed, otherwise show integer
      const formatted = wan % 1 === 0 ? wan.toFixed(0) : wan.toFixed(2);
      return `${sign}${formatted}万`;
    } else {
      // English: display as "xxk" (1000 units)
      const k = absAmount / 1000;
      const formatted = k % 1 === 0 ? k.toFixed(0) : k.toFixed(1);
      return `${sign}${formatted}k`;
    }
  }

  // Below threshold, use standard formatting
  return formatCurrency(amount);
}

/** Format percentage with sign */
export function formatPercent(value: number, decimals: number = 2): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(decimals)}%`;
}

/** Format change amount with sign */
export function formatChange(amount: number): string {
  const sign = amount > 0 ? "+" : "";
  return `${sign}${formatCurrency(amount)}`;
}

/**
 * Format a market turnover stored in 亿元 / 亿港元.
 *
 * Chinese keeps the market-native unit (万亿 / 亿); English switches to the
 * compact T/B form. Values are deliberately stored in 亿 (see
 * `MarketTurnoverSnapshot`) so `Misc.md` stays readable.
 */
export function formatTurnoverYi(
  yi: number,
  currency: "CNY" | "HKD" = "CNY",
): string {
  if (!Number.isFinite(yi)) return "—";
  if (yi === 0) return "0";

  const locale = getLocale();
  const sign = yi < 0 ? "-" : "";
  const abs = Math.abs(yi);

  if (locale === "zh") {
    const value =
      abs >= 10000
        ? `${trimTrailingZeros((abs / 10000).toFixed(2))}万亿`
        : `${trimTrailingZeros(abs.toFixed(1))}亿`;
    return `${sign}${value}${currency === "HKD" ? "港元" : ""}`;
  }

  const base = abs * 1e8;
  const symbol = currency === "HKD" ? "HK$" : "¥";
  const value =
    base >= 1e12
      ? `${trimTrailingZeros((base / 1e12).toFixed(2))}T`
      : `${trimTrailingZeros((base / 1e9).toFixed(1))}B`;
  return `${sign}${symbol}${value}`;
}

function trimTrailingZeros(value: string): string {
  return value.replace(/\.?0+$/, "");
}

/** Format an ISO timestamp as local "HH:mm" (empty string when invalid) */
export function formatClockTime(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(
    d.getMinutes(),
  ).padStart(2, "0")}`;
}

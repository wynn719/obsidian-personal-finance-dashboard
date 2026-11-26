/**
 * Holding write use-cases.
 *
 * The symbol lookup (network) stays in the form; this use-case receives the
 * already-resolved name/currency and owns the field-level rules that used to
 * live inline in `holding-form.tsx`: quote data is preserved only while the
 * symbol is unchanged, and a symbol change drops the previous instrument's
 * cost price / price / quote metadata.
 */

import type { HoldingCurrency, StockHolding } from "../domain/models";
import { generateId } from "../shared/ids";
import { roundAmount } from "../shared/money";
import { fail, ok, type CommandResult } from "./result";
import { hasText } from "./validation";

export interface HoldingPort {
  addHolding(holding: StockHolding): Promise<void>;
  updateHolding(holding: StockHolding): Promise<void>;
  deleteHolding(id: string): Promise<void>;
}

export interface SaveHoldingInput {
  existing?: StockHolding;
  symbol: string;
  /** Raw form values; parsed and validated here. */
  shares: string;
  costPrice: string;
  /** Name from the quote lookup (read-only in the form). */
  name: string;
  /** Currency from the quote lookup; null until the symbol is resolved. */
  currency: HoldingCurrency | null;
}

export async function saveHolding(
  store: HoldingPort,
  input: SaveHoldingInput,
): Promise<CommandResult<StockHolding>> {
  const symbol = input.symbol.trim();
  const shares = parseFloat(input.shares);
  const hasCost = input.costPrice.trim() !== "";
  const cost = Number(input.costPrice);

  if (!symbol) return fail("modal.holding.invalidSymbol");
  if (isNaN(shares) || shares <= 0) return fail("modal.holding.invalidShares");
  if (hasCost && !Number.isFinite(cost)) {
    return fail("modal.holding.invalidCostPrice");
  }
  if (!hasText(input.name) || !input.currency) {
    return fail("modal.holding.symbolNotFound");
  }

  const existing = input.existing;
  const currency: HoldingCurrency = input.currency;

  // Currency follows the symbol; fxRate falls back to a sensible default
  // (the real rate arrives with the next quote refresh).
  const defaultFx =
    currency === "CNY"
      ? 1
      : existing?.currency === currency
        ? (existing.fxRate ?? 1)
        : 1;

  // Keep previous quote data when symbol/shares are unchanged
  const symbolUnchanged = existing?.symbol === symbol;
  const sharesUnchanged = existing?.shares === shares;

  const holding: StockHolding = {
    id: existing?.id ?? generateId(),
    name: input.name.trim(),
    symbol,
    shares,
    currency,
    fxRate: symbolUnchanged ? (existing?.fxRate ?? defaultFx) : defaultFx,
    amount:
      symbolUnchanged && sharesUnchanged && existing
        ? existing.amount
        : roundAmount(shares * (existing?.price ?? 0)),
    price: symbolUnchanged ? existing?.price : undefined,
    // 换了代码就不把旧标的的摊薄成本带过去
    costPrice:
      existing && !symbolUnchanged
        ? undefined
        : hasCost
          ? roundAmount(cost, 4)
          : undefined,
    priceChangePercent: symbolUnchanged
      ? existing?.priceChangePercent
      : undefined,
    quoteTime: symbolUnchanged ? existing?.quoteTime : undefined,
  };

  try {
    if (existing) {
      await store.updateHolding(holding);
    } else {
      await store.addHolding(holding);
    }
  } catch (error) {
    console.error("saveHolding failed", error);
    return fail("modal.common.saveFailed");
  }

  return ok(holding, { key: "modal.holding.saved" });
}

export async function deleteHolding(
  store: HoldingPort,
  id: string,
): Promise<CommandResult<void>> {
  try {
    await store.deleteHolding(id);
  } catch (error) {
    console.error("deleteHolding failed", error);
    return fail("modal.common.deleteFailed");
  }
  return ok(undefined);
}

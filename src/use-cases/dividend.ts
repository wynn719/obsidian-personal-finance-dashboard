/** Dividend write use-case. */

import type { DividendRecord } from "../domain/models";
import { generateId } from "../shared/ids";
import { fail, ok, type CommandResult } from "./result";
import { hasDate, hasText, parsePositiveAmount } from "./validation";

export interface DividendPort {
  addDividend(record: DividendRecord): Promise<void>;
  updateDividend(record: DividendRecord): Promise<void>;
}

export interface SaveDividendInput {
  existing?: DividendRecord;
  date: string;
  stockName: string;
  /** Raw form value; parsed and validated here. */
  amount: string;
  note: string;
}

export async function saveDividend(
  store: DividendPort,
  input: SaveDividendInput,
): Promise<CommandResult<DividendRecord>> {
  if (!hasDate(input.date)) return fail("modal.dividend.invalidDate");
  if (!hasText(input.stockName)) return fail("modal.dividend.invalidStockName");

  const amount = parsePositiveAmount(input.amount);
  if (amount === null) return fail("modal.dividend.invalidAmount");

  const record: DividendRecord = {
    id: input.existing?.id ?? generateId(),
    date: input.date,
    stockName: input.stockName.trim(),
    amount,
    note: input.note || undefined,
  };

  try {
    if (input.existing) {
      await store.updateDividend(record);
    } else {
      await store.addDividend(record);
    }
  } catch (error) {
    console.error("saveDividend failed", error);
    return fail("modal.common.saveFailed");
  }

  return ok(record, { key: "modal.dividend.saved" });
}

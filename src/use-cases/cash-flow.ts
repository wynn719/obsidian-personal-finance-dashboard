/**
 * Cash-flow write use-cases: validate the form input, build the record, and
 * persist it. No UI dependency — failures come back as translation keys.
 */

import type { CashFlowRecord, CashFlowType } from "../domain/models";
import { generateId } from "../shared/ids";
import { fail, ok, type CommandResult } from "./result";
import { hasDate, hasText, parsePositiveAmount } from "./validation";

/** The slice of `DataStore` a cash-flow write needs. */
export interface CashFlowPort {
  addCashFlow(record: CashFlowRecord): Promise<void>;
  updateCashFlow(record: CashFlowRecord): Promise<void>;
  deleteCashFlow(id: string): Promise<void>;
}

export interface SaveCashFlowInput {
  /** Present when editing an existing record (its id is preserved). */
  existing?: CashFlowRecord;
  type: CashFlowType;
  date: string;
  /** Raw form value; parsed and validated here. */
  amount: string;
  category: string;
  note: string;
}

export async function saveCashFlow(
  store: CashFlowPort,
  input: SaveCashFlowInput,
): Promise<CommandResult<CashFlowRecord>> {
  if (!hasDate(input.date)) return fail("modal.cashFlow.invalidDate");

  const amount = parsePositiveAmount(input.amount);
  if (amount === null) return fail("modal.cashFlow.invalidAmount");

  if (!hasText(input.category)) return fail("modal.cashFlow.invalidCategory");

  const record: CashFlowRecord = {
    id: input.existing?.id ?? generateId(),
    type: input.type,
    date: input.date,
    amount,
    category: input.category,
    note: input.note || undefined,
  };

  try {
    if (input.existing) {
      await store.updateCashFlow(record);
    } else {
      await store.addCashFlow(record);
    }
  } catch (error) {
    console.error("saveCashFlow failed", error);
    return fail("modal.common.saveFailed");
  }

  return ok(record, {
    key:
      input.type === "income"
        ? "modal.cashFlow.savedIncome"
        : "modal.cashFlow.savedExpense",
  });
}

export async function deleteCashFlow(
  store: CashFlowPort,
  id: string,
): Promise<CommandResult<void>> {
  try {
    await store.deleteCashFlow(id);
  } catch (error) {
    console.error("deleteCashFlow failed", error);
    return fail("modal.common.deleteFailed");
  }
  return ok(undefined);
}

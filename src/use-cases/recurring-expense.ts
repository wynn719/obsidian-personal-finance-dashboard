/** Recurring-expense (subscription) rule use-cases. */

import type { RecurringExpense, RecurringFrequency } from "../domain/models";
import { generateId } from "../shared/ids";
import { roundAmount } from "../shared/money";
import { fail, ok, type CommandResult } from "./result";
import { hasDate, hasText, parsePositiveAmount } from "./validation";

export interface RecurringExpensePort {
  addRecurringExpense(rule: RecurringExpense): Promise<void>;
  updateRecurringExpense(rule: RecurringExpense): Promise<void>;
  deleteRecurringExpense(id: string): Promise<void>;
}

export interface SaveRecurringExpenseInput {
  existing?: RecurringExpense;
  name: string;
  /** Raw form value; parsed and validated here. */
  amount: string;
  category: string;
  frequency: RecurringFrequency;
  startDate: string;
  endDate: string;
  note: string;
}

export async function saveRecurringExpense(
  store: RecurringExpensePort,
  input: SaveRecurringExpenseInput,
): Promise<CommandResult<RecurringExpense>> {
  if (!hasText(input.name)) return fail("modal.recurring.invalidName");

  const amount = parsePositiveAmount(input.amount);
  if (amount === null) return fail("modal.recurring.invalidAmount");

  if (!hasText(input.category)) return fail("modal.recurring.invalidCategory");
  if (!hasDate(input.startDate)) return fail("modal.recurring.invalidStartDate");
  if (
    input.endDate &&
    (!hasDate(input.endDate) || input.endDate < input.startDate)
  ) {
    return fail("modal.recurring.invalidEndDate");
  }

  const rule: RecurringExpense = {
    id: input.existing?.id ?? generateId(),
    name: input.name.trim(),
    amount: roundAmount(amount),
    category: input.category,
    frequency: input.frequency,
    startDate: input.startDate,
    endDate: input.endDate || undefined,
    note: input.note.trim() || undefined,
  };

  try {
    if (input.existing) {
      await store.updateRecurringExpense(rule);
    } else {
      await store.addRecurringExpense(rule);
    }
  } catch (error) {
    console.error("saveRecurringExpense failed", error);
    return fail("modal.common.saveFailed");
  }

  return ok(rule, { key: "modal.recurring.saved" });
}

export async function deleteRecurringExpense(
  store: RecurringExpensePort,
  id: string,
): Promise<CommandResult<void>> {
  try {
    await store.deleteRecurringExpense(id);
  } catch (error) {
    console.error("deleteRecurringExpense failed", error);
    return fail("modal.common.deleteFailed");
  }
  return ok(undefined);
}

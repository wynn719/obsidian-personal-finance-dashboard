/**
 * Delete every record attached to one month (the overview table's row action).
 *
 * A snapshot and its cash flows live in the same year file, but each delete is
 * an independent read-modify-write, so the pair cannot be committed atomically.
 * The rule here is therefore: attempt both, never let the first failure skip
 * the second, and report a partial failure instead of leaving the UI silent.
 */

import type { AssetSnapshot, CashFlowRecord } from "../domain/models";
import { fail, ok, type CommandResult } from "./result";

export interface MonthDeleter {
  getSnapshotByMonth(month: string): AssetSnapshot | undefined;
  getCashFlowByMonth(month: string): CashFlowRecord[];
  deleteSnapshot(month: string): Promise<void>;
  deleteCashFlowByMonth(month: string): Promise<void>;
}

export interface DeleteMonthOutcome {
  deletedSnapshot: boolean;
  deletedCashFlows: boolean;
}

export async function deleteMonth(
  store: MonthDeleter,
  month: string,
): Promise<CommandResult<DeleteMonthOutcome>> {
  const hasSnapshot = Boolean(store.getSnapshotByMonth(month));
  const hasCashFlows = store.getCashFlowByMonth(month).length > 0;

  // Nothing to do — no write, no notice.
  if (!hasSnapshot && !hasCashFlows) {
    return ok({ deletedSnapshot: false, deletedCashFlows: false });
  }

  let snapshotOk = !hasSnapshot;
  let cashFlowsOk = !hasCashFlows;

  if (hasSnapshot) {
    try {
      await store.deleteSnapshot(month);
      snapshotOk = true;
    } catch (error) {
      console.error("deleteMonth: snapshot delete failed", error);
    }
  }

  if (hasCashFlows) {
    try {
      await store.deleteCashFlowByMonth(month);
      cashFlowsOk = true;
    } catch (error) {
      console.error("deleteMonth: cash-flow delete failed", error);
    }
  }

  if (!snapshotOk || !cashFlowsOk) {
    return fail("modal.common.deletePartial", { month });
  }

  return ok({ deletedSnapshot: hasSnapshot, deletedCashFlows: hasCashFlows });
}

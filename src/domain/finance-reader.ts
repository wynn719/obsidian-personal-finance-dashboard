/**
 * Read-only view of the finance data that the calculation layer needs.
 *
 * `FinanceCalculator` depends on this interface rather than on the concrete
 * `DataStore`, so its tests can hand it a plain object instead of a full
 * repository (with vault, file watching and persistence).
 */

import type { MonthRange } from "./period";
import type {
  AssetSnapshot,
  CashFlowRecord,
  DividendRecord,
  RecurringExpense,
  StockHolding,
} from "./models";

export interface FinanceReader {
  getSnapshotsInRange(range: MonthRange): AssetSnapshot[];
  /** Every loaded snapshot, for baselines that precede the selected range. */
  getAllSnapshots(): AssetSnapshot[];
  getPreviousSnapshotBefore(month: string): AssetSnapshot | undefined;
  getSnapshotByMonth(month: string): AssetSnapshot | undefined;
  getCashFlowRecordsInRange(range: MonthRange): CashFlowRecord[];
  getCashFlowByMonth(month: string): CashFlowRecord[];
  getDividendRecordsInRange(range: MonthRange): DividendRecord[];
  getRecurringExpenses(): RecurringExpense[];
  /** Non-yearly holdings from Misc.md, sorted by CNY market value. */
  getHoldings(): StockHolding[];
}

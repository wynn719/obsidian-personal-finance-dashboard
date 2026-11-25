import { DataStore } from "./data-store";
import { FinanceSettings, TargetAllocation } from "./models";
import {
  listMonths,
  normalizeRange,
  type MonthRange,
} from "./period";
import {
  recurringExpenseForMonth,
  recurringExpenseTotal,
} from "./recurring";

// ============================================================
// Computed result types
// ============================================================

export interface PeriodDashboardMetrics {
  /** Latest known total at/before the period end */
  totalAssets: number;
  /** Period-end snapshot vs the snapshot immediately before it */
  momChange: number;
  momPercent: number;
  /** Income / expense / dividends summed inside the period */
  periodIncome: number;
  periodExpense: number;
  periodSurplus: number;
  periodDividends: number;
  /** Snapshot month used for point-in-time values; null when none exists */
  asOfMonth: string | null;
}

export interface AllocationRow {
  category: string;
  amount: number;
  currentPercent: number;
  targetPercent: number | null;
  targetAmount: number | null;
  deviation: number | null;
  rebalanceAmount: number | null;
}

export interface MonthlyOverviewRow {
  month: string;
  salaryIncome: number;
  otherIncome: number;
  categoryAmounts: Record<string, number>;
  totalAssets: number;
  momPercent: number | null;
  investmentReturn: number | null;
  note: string;
}

export interface MonthlyCashFlowRow {
  month: string;
  income: number;
  expense: number;
  netCashFlow: number;
}

export interface MonthlyTotalAssetsRow {
  month: string;
  totalAssets: number;
}

export interface DividendSummaryRow {
  stockName: string;
  amounts: number[];
  total: number;
}

// ============================================================
// Calculator
// ============================================================

export class FinanceCalculator {
  private store: DataStore;

  constructor(store: DataStore) {
    this.store = store;
  }

  // ----------------------------------------------------------
  // Dashboard top-level metrics (period-aware)
  // ----------------------------------------------------------

  getPeriodMetrics(range: MonthRange): PeriodDashboardMetrics {
    const normalized = normalizeRange(range);

    // Point-in-time values: the last snapshot inside the period. Do not fall
    // back to an older period — a historical range without snapshots must not
    // show today's allocation.
    const snapshots = this.store.getSnapshotsInRange(normalized);
    const endSnapshot = snapshots[snapshots.length - 1];
    const prevSnapshot = endSnapshot
      ? this.store.getPreviousSnapshotBefore(endSnapshot.month)
      : undefined;

    const totalAssets = endSnapshot?.totalAssets ?? 0;
    const prevTotal = prevSnapshot?.totalAssets ?? 0;
    const momChange = totalAssets - prevTotal;
    const momPercent = prevTotal !== 0 ? (momChange / prevTotal) * 100 : 0;

    // Flow values: every record inside the period.
    const cashFlows = this.store.getCashFlowRecordsInRange(normalized);
    const periodIncome = cashFlows
      .filter((r) => r.type === "income")
      .reduce((sum, r) => sum + r.amount, 0);
    // Recurring rules are virtual charges: merge them into the expense total
    // so the metrics match what the user actually paid.
    const recurringExpense = recurringExpenseTotal(
      this.store.getRecurringExpenses(),
      normalized,
    );
    const periodExpense =
      cashFlows
        .filter((r) => r.type === "expense")
        .reduce((sum, r) => sum + r.amount, 0) + recurringExpense;
    const periodDividends = this.store
      .getDividendRecordsInRange(normalized)
      .reduce((sum, r) => sum + r.amount, 0);

    return {
      totalAssets,
      momChange,
      momPercent,
      periodIncome,
      periodExpense,
      periodSurplus: periodIncome - periodExpense,
      periodDividends,
      asOfMonth: endSnapshot?.month ?? null,
    };
  }

  // ----------------------------------------------------------
  // Asset allocation table (period-end snapshot)
  // ----------------------------------------------------------

  getAllocationRows(
    month: string,
    targets: TargetAllocation[],
  ): AllocationRow[] {
    const snapshot = this.store.getSnapshotByMonth(month);
    if (!snapshot) return [];

    const total = snapshot.totalAssets;
    const targetMap = new Map(targets.map((t) => [t.category, t.percentage]));

    return snapshot.categories.map((cat) => {
      const currentPercent = total > 0 ? (cat.amount / total) * 100 : 0;
      const targetPercent = targetMap.get(cat.category) ?? null;
      const targetAmount =
        targetPercent !== null ? total * (targetPercent / 100) : null;
      const deviation =
        targetPercent !== null ? currentPercent - targetPercent : null;
      const rebalanceAmount =
        targetAmount !== null ? targetAmount - cat.amount : null;

      return {
        category: cat.category,
        amount: cat.amount,
        currentPercent,
        targetPercent,
        targetAmount,
        deviation,
        rebalanceAmount,
      };
    });
  }

  // ----------------------------------------------------------
  // Monthly overview table (snapshots inside the period)
  // ----------------------------------------------------------

  getMonthlyOverview(
    settings: FinanceSettings | undefined,
    range: MonthRange,
  ): MonthlyOverviewRow[] {
    const normalized = normalizeRange(range);
    const allSnapshots = this.store
      .getAllSnapshots()
      .sort((a, b) => a.month.localeCompare(b.month));
    const snapshots = allSnapshots.filter(
      (s) => s.month >= normalized.start && s.month <= normalized.end,
    );
    // Baseline for the first visible row's MoM / investment return.
    const baseline = allSnapshots.filter(
      (s) => s.month < normalized.start,
    );

    // Use the first income category as "salary" category, fallback to "工资"
    const salaryCategory = settings?.incomeCategories?.[0] ?? "工资";
    const recurringRules = this.store.getRecurringExpenses();

    return snapshots.map((snapshot, idx) => {
      const cashFlows = this.store.getCashFlowByMonth(snapshot.month);
      const salaryIncome = cashFlows
        .filter((r) => r.type === "income" && r.category === salaryCategory)
        .reduce((sum, r) => sum + r.amount, 0);
      const otherIncome = cashFlows
        .filter((r) => r.type === "income" && r.category !== salaryCategory)
        .reduce((sum, r) => sum + r.amount, 0);

      const prevSnapshot =
        idx > 0 ? snapshots[idx - 1] : baseline[baseline.length - 1];
      const prevTotal = prevSnapshot?.totalAssets ?? null;

      const totalExpense =
        cashFlows
          .filter((r) => r.type === "expense")
          .reduce((sum, r) => sum + r.amount, 0) +
        recurringExpenseForMonth(recurringRules, snapshot.month);
      const netCashFlow = salaryIncome + otherIncome - totalExpense;

      let momPercent: number | null = null;
      let investmentReturn: number | null = null;

      if (prevTotal !== null && prevTotal !== 0) {
        momPercent = ((snapshot.totalAssets - prevTotal) / prevTotal) * 100;
        // 投资收益 = 总资产变化 - 净现金流（收入 - 支出）
        investmentReturn =
          snapshot.totalAssets - prevTotal - netCashFlow;
      }

      const categoryAmounts: Record<string, number> = {};
      snapshot.categories.forEach((cat) => {
        categoryAmounts[cat.category] = cat.amount;
      });

      return {
        month: snapshot.month,
        salaryIncome,
        otherIncome,
        categoryAmounts,
        totalAssets: snapshot.totalAssets,
        momPercent,
        investmentReturn,
        note: snapshot.note ?? "",
      };
    });
  }

  // ----------------------------------------------------------
  // Monthly cash flow for chart (every month in the period)
  // ----------------------------------------------------------

  getMonthlyCashFlowForRange(range: MonthRange): MonthlyCashFlowRow[] {
    const recurringRules = this.store.getRecurringExpenses();
    return listMonths(normalizeRange(range)).map((month) => {
      const records = this.store.getCashFlowByMonth(month);
      const income = records
        .filter((r) => r.type === "income")
        .reduce((sum, r) => sum + r.amount, 0);
      const expense =
        records
          .filter((r) => r.type === "expense")
          .reduce((sum, r) => sum + r.amount, 0) +
        recurringExpenseForMonth(recurringRules, month);

      return { month, income, expense, netCashFlow: income - expense };
    });
  }

  // ----------------------------------------------------------
  // Monthly total assets for chart (snapshots inside the period)
  // ----------------------------------------------------------

  getMonthlyTotalAssetsForRange(
    range: MonthRange,
  ): MonthlyTotalAssetsRow[] {
    return this.store.getSnapshotsInRange(normalizeRange(range)).map(
      (snapshot) => ({
        month: snapshot.month,
        totalAssets: snapshot.totalAssets,
      }),
    );
  }

  // ----------------------------------------------------------
  // Dividend summary (records inside the period)
  // ----------------------------------------------------------

  getDividendSummaryForRange(range: MonthRange): {
    rows: DividendSummaryRow[];
    grandTotal: number;
  } {
    const records = this.store.getDividendRecordsInRange(
      normalizeRange(range),
    );
    const grouped = new Map<string, number[]>();

    records.forEach((r) => {
      if (!grouped.has(r.stockName)) {
        grouped.set(r.stockName, []);
      }
      grouped.get(r.stockName)!.push(r.amount);
    });

    const rows: DividendSummaryRow[] = [];
    let grandTotal = 0;

    grouped.forEach((amounts, stockName) => {
      const total = amounts.reduce((s, a) => s + a, 0);
      grandTotal += total;
      rows.push({ stockName, amounts, total });
    });

    return { rows, grandTotal };
  }

  // ----------------------------------------------------------
  // Helpers
  // ----------------------------------------------------------

  /** Unique asset categories across the snapshots inside the period */
  getAllCategoriesForRange(range: MonthRange): string[] {
    const cats = new Set<string>();
    this.store
      .getSnapshotsInRange(normalizeRange(range))
      .forEach((snapshot) => {
        snapshot.categories.forEach((cat) => cats.add(cat.category));
      });
    return Array.from(cats);
  }
}

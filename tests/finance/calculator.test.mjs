import test from "node:test";
import assert from "node:assert/strict";

const bundle = await import(process.env.FINANCE_BUNDLE);
const { FinanceCalculator } = bundle;

function snapshot(month, amounts) {
  const categories = Object.entries(amounts).map(([category, amount]) => ({
    category,
    amount,
  }));
  return {
    id: `snap-${month}`,
    month,
    categories,
    totalAssets: categories.reduce((sum, entry) => sum + entry.amount, 0),
  };
}

const SNAPSHOTS = [
  snapshot("2026-01", { A: 60, B: 40 }),
  snapshot("2026-02", { A: 70, B: 50 }),
  snapshot("2026-03", { A: 80, B: 70 }),
];
const CASH_FLOWS = [
  { id: "cf-1", type: "income", date: "2026-01-05", amount: 10, category: "工资" },
  { id: "cf-2", type: "expense", date: "2026-01-20", amount: 5, category: "餐饮" },
  { id: "cf-3", type: "income", date: "2026-02-05", amount: 20, category: "工资" },
  { id: "cf-4", type: "expense", date: "2026-02-20", amount: 8, category: "餐饮" },
  { id: "cf-5", type: "income", date: "2026-03-05", amount: 30, category: "副业" },
  { id: "cf-6", type: "expense", date: "2026-03-20", amount: 10, category: "餐饮" },
];
const DIVIDENDS = [
  { id: "dv-1", date: "2026-01-15", stockName: "甲", amount: 5 },
  { id: "dv-2", date: "2026-02-15", stockName: "乙", amount: 7 },
  { id: "dv-3", date: "2026-03-15", stockName: "甲", amount: 2 },
];

function createStore({ snapshots, cashFlows, dividends, recurring = [] }) {
  const sortedSnapshots = [...snapshots].sort((a, b) =>
    a.month.localeCompare(b.month),
  );
  const inRange = (month, range) =>
    month >= range.start && month <= range.end;

  return {
    getAllSnapshots: () => sortedSnapshots,
    getSnapshotsInRange: (range) =>
      sortedSnapshots.filter((s) => inRange(s.month, range)),
    getSnapshotByMonth: (month) =>
      sortedSnapshots.find((s) => s.month === month),
    getPreviousSnapshotBefore: (month) =>
      sortedSnapshots.filter((s) => s.month < month).at(-1),
    getCashFlowRecordsInRange: (range) =>
      cashFlows.filter((r) => inRange(r.date.substring(0, 7), range)),
    getCashFlowByMonth: (month) =>
      cashFlows.filter((r) => r.date.startsWith(month)),
    getDividendRecordsInRange: (range) =>
      dividends.filter((r) => inRange(r.date.substring(0, 7), range)),
    getRecurringExpenses: () => recurring,
  };
}

const calculator = new FinanceCalculator(
  createStore({
    snapshots: SNAPSHOTS,
    cashFlows: CASH_FLOWS,
    dividends: DIVIDENDS,
  }),
);

const RECURRING = [
  {
    id: "rec-1",
    name: "订阅",
    amount: 10,
    category: "订阅",
    frequency: "monthly",
    startDate: "2026-01-10",
  },
];

const recurringCalculator = new FinanceCalculator(
  createStore({
    snapshots: SNAPSHOTS,
    cashFlows: CASH_FLOWS,
    dividends: DIVIDENDS,
    recurring: RECURRING,
  }),
);

test("getPeriodMetrics uses the period-end snapshot and sums flows", () => {
  const metrics = calculator.getPeriodMetrics({
    start: "2026-01",
    end: "2026-03",
  });

  assert.equal(metrics.totalAssets, 150);
  assert.equal(metrics.momChange, 30);
  assert.equal(metrics.momPercent, 25);
  assert.equal(metrics.periodIncome, 60);
  assert.equal(metrics.periodExpense, 23);
  assert.equal(metrics.periodSurplus, 37);
  assert.equal(metrics.periodDividends, 14);
  assert.equal(metrics.asOfMonth, "2026-03");
});

test("getPeriodMetrics does not borrow a snapshot from outside the period", () => {
  const metrics = calculator.getPeriodMetrics({
    start: "2026-04",
    end: "2026-04",
  });

  assert.equal(metrics.totalAssets, 0);
  assert.equal(metrics.momChange, 0);
  assert.equal(metrics.periodIncome, 0);
  assert.equal(metrics.periodExpense, 0);
  assert.equal(metrics.periodDividends, 0);
  assert.equal(metrics.asOfMonth, null);
});

test("getAllocationRows uses the period-end snapshot", () => {
  const rows = calculator.getAllocationRows("2026-03", [
    { category: "A", percentage: 60 },
    { category: "B", percentage: 40 },
  ]);

  const a = rows.find((row) => row.category === "A");
  close(a.amount, 80);
  close(a.currentPercent, 53.3333);
  close(a.deviation, -6.6667);
  close(a.rebalanceAmount, 10);

  const b = rows.find((row) => row.category === "B");
  close(b.currentPercent, 46.6667);
});

test("getMonthlyOverview only returns rows in range, with a baseline MoM", () => {
  const rows = calculator.getMonthlyOverview(
    { incomeCategories: ["工资"], expenseCategories: [], assetCategories: [] },
    { start: "2026-02", end: "2026-03" },
  );

  assert.deepEqual(
    rows.map((row) => row.month),
    ["2026-02", "2026-03"],
  );
  close(rows[0].momPercent, 20);
  close(rows[0].investmentReturn, 8);
  close(rows[1].momPercent, 25);
  close(rows[1].investmentReturn, 10);
});

test("getMonthlyCashFlowForRange includes every month in the period", () => {
  const rows = calculator.getMonthlyCashFlowForRange({
    start: "2026-01",
    end: "2026-03",
  });

  assert.deepEqual(
    rows.map((row) => row.month),
    ["2026-01", "2026-02", "2026-03"],
  );
  assert.deepEqual(
    rows.map((row) => [row.income, row.expense, row.netCashFlow]),
    [
      [10, 5, 5],
      [20, 8, 12],
      [30, 10, 20],
    ],
  );
});

test("getMonthlyTotalAssetsForRange keeps only snapshot months", () => {
  const rows = calculator.getMonthlyTotalAssetsForRange({
    start: "2026-01",
    end: "2026-04",
  });

  assert.deepEqual(rows, [
    { month: "2026-01", totalAssets: 100 },
    { month: "2026-02", totalAssets: 120 },
    { month: "2026-03", totalAssets: 150 },
  ]);
});

test("getDividendSummaryForRange groups records inside the period", () => {
  const { rows, grandTotal } = calculator.getDividendSummaryForRange({
    start: "2026-01",
    end: "2026-03",
  });

  assert.equal(grandTotal, 14);
  const a = rows.find((row) => row.stockName === "甲");
  assert.deepEqual(a.amounts, [5, 2]);
  assert.equal(a.total, 7);
  const b = rows.find((row) => row.stockName === "乙");
  assert.deepEqual(b.amounts, [7]);
});

test("getAllCategoriesForRange unions categories in the period", () => {
  assert.deepEqual(
    calculator.getAllCategoriesForRange({
      start: "2026-02",
      end: "2026-03",
    }),
    ["A", "B"],
  );
  assert.deepEqual(
    calculator.getAllCategoriesForRange({
      start: "2026-04",
      end: "2026-04",
    }),
    [],
  );
});

test("recurring rules are merged into period and monthly expense totals", () => {
  const metrics = recurringCalculator.getPeriodMetrics({
    start: "2026-01",
    end: "2026-03",
  });
  assert.equal(metrics.periodExpense, 53);
  assert.equal(metrics.periodSurplus, 7);

  const cash = recurringCalculator.getMonthlyCashFlowForRange({
    start: "2026-01",
    end: "2026-03",
  });
  assert.deepEqual(
    cash.map((row) => [row.month, row.expense, row.netCashFlow]),
    [
      ["2026-01", 15, -5],
      ["2026-02", 18, 2],
      ["2026-03", 20, 10],
    ],
  );

  const overview = recurringCalculator.getMonthlyOverview(
    { incomeCategories: ["工资"], expenseCategories: [], assetCategories: [] },
    { start: "2026-02", end: "2026-03" },
  );
  // Investment return = asset change − net cash flow, so the recurring
  // charges must reduce it too.
  close(overview[0].investmentReturn, 18);
  close(overview[1].investmentReturn, 20);
});

test("periods before the first recurring charge are unaffected", () => {
  const metrics = recurringCalculator.getPeriodMetrics({
    start: "2025-12",
    end: "2025-12",
  });
  assert.equal(metrics.periodExpense, 0);
});

function close(actual, expected, epsilon = 1e-4) {
  assert.ok(
    Math.abs(actual - expected) < epsilon,
    `expected ${expected}, got ${actual}`,
  );
}

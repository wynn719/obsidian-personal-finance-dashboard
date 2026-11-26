import test from "node:test";
import assert from "node:assert/strict";

const bundle = await import(process.env.FINANCE_BUNDLE);
const { FinanceCalculator } = bundle;

/** In-memory `FinanceReader` — same shape the calculator depends on. */
function reader({
  snapshots = [],
  cashFlows = [],
  dividends = [],
  recurring = [],
  holdings = [],
} = {}) {
  const sorted = [...snapshots].sort((a, b) => a.month.localeCompare(b.month));
  const inRange = (month, range) =>
    month >= range.start && month <= range.end;

  return {
    getAllSnapshots: () => sorted,
    getSnapshotsInRange: (range) =>
      sorted.filter((s) => inRange(s.month, range)),
    getSnapshotByMonth: (month) => sorted.find((s) => s.month === month),
    getPreviousSnapshotBefore: (month) =>
      sorted.filter((s) => s.month < month).at(-1),
    getCashFlowRecordsInRange: (range) =>
      cashFlows.filter((r) => inRange(r.date.slice(0, 7), range)),
    getCashFlowByMonth: (month) =>
      cashFlows.filter((r) => r.date.startsWith(month)),
    getDividendRecordsInRange: (range) =>
      dividends.filter((r) => inRange(r.date.slice(0, 7), range)),
    getRecurringExpenses: () => recurring,
    getHoldings: () => holdings,
  };
}

const snapshot = (month, amounts) => {
  const categories = Object.entries(amounts).map(([category, amount]) => ({
    category,
    amount,
  }));
  return {
    id: `snap-${month}`,
    month,
    categories,
    totalAssets: categories.reduce((sum, c) => sum + c.amount, 0),
  };
};

function close(actual, expected, epsilon = 1e-4) {
  assert.ok(
    Math.abs(actual - expected) < epsilon,
    `expected ${expected}, got ${actual}`,
  );
}

// ------------------------------------------------------------ holdings view

const HOLDINGS = [
  {
    id: "h-cny",
    name: "茅台",
    symbol: "600519",
    shares: 10,
    price: 10,
    currency: "CNY",
    fxRate: 1,
    amount: 0,
  },
  {
    id: "h-usd",
    name: "Apple",
    symbol: "AAPL",
    shares: 0,
    price: 0,
    currency: "USD",
    fxRate: 7,
    amount: 10,
  },
];

test("getHoldingsView values every holding and weights sum to 100", () => {
  const calc = new FinanceCalculator(reader({ holdings: HOLDINGS }));
  const view = calc.getHoldingsView("CNY");

  assert.equal(view.displayCurrency, "CNY");
  assert.equal(view.total, 170);
  assert.equal(view.rows.length, 2);
  assert.equal(view.rows[0].value, 100);
  assert.equal(view.rows[1].value, 70);
  close(view.rows[0].weight, (100 / 170) * 100);
  close(view.rows[1].weight, (70 / 170) * 100);
  close(view.rows[0].weight + view.rows[1].weight, 100);
});

test("getHoldingsView preserves the store's ordering", () => {
  const calc = new FinanceCalculator(reader({ holdings: HOLDINGS }));
  assert.deepEqual(
    calc.getHoldingsView().rows.map((row) => row.holding.id),
    ["h-cny", "h-usd"],
  );
});

test("getHoldingsView has no weights for an empty portfolio", () => {
  const calc = new FinanceCalculator(reader({ holdings: [] }));
  const view = calc.getHoldingsView();

  assert.equal(view.total, 0);
  assert.deepEqual(view.rows, []);
});

test("getHoldingsView makes weight null when the total is zero", () => {
  const empty = {
    id: "h-zero",
    name: "空仓",
    symbol: "000001",
    shares: 0,
    price: 0,
    currency: "CNY",
    fxRate: 1,
    amount: 0,
  };
  const view = new FinanceCalculator(
    reader({ holdings: [empty] }),
  ).getHoldingsView();

  assert.equal(view.total, 0);
  assert.equal(view.rows[0].weight, null);
});

test("getHoldingsView values a same-currency portfolio natively", () => {
  const usd = [
    {
      id: "h-usd-1",
      name: "Apple",
      symbol: "AAPL",
      shares: 0,
      price: 0,
      currency: "USD",
      fxRate: 7,
      amount: 10,
    },
    {
      id: "h-usd-2",
      name: "Microsoft",
      symbol: "MSFT",
      shares: 2,
      price: 5,
      currency: "USD",
      fxRate: 7,
      amount: 0,
    },
  ];
  const view = new FinanceCalculator(reader({ holdings: usd }))
    .getHoldingsView("USD");

  assert.equal(view.total, 20);
  close(view.rows[0].weight, 50);
  close(view.rows[1].weight, 50);
});

// ----------------------------------------------------------- recurring view

const MONTHLY_RULE = {
  id: "rec-1",
  name: "iCloud",
  amount: 6,
  category: "订阅",
  frequency: "monthly",
  startDate: "2026-01-10",
};

test("getRecurringView expands rules inside the period", () => {
  const calc = new FinanceCalculator(reader({ recurring: [MONTHLY_RULE] }));
  const view = calc.getRecurringView(
    { start: "2026-02", end: "2026-03" },
    "2026-02-15",
  );

  assert.equal(view.rows.length, 1);
  assert.deepEqual(view.rows[0].occurrences, ["2026-02-10", "2026-03-10"]);
  assert.equal(view.rows[0].periodTotal, 12);
  assert.equal(view.periodTotal, 12);
});

test("getRecurringView is empty without rules", () => {
  const view = new FinanceCalculator(reader()).getRecurringView(
    { start: "2026-01", end: "2026-03" },
    "2026-02-15",
  );
  assert.deepEqual(view.rows, []);
  assert.equal(view.periodTotal, 0);
});

// -------------------------------------------------------- cash-flow ordering

test("getCashFlowRecordsForRange filters the period and sorts newest first", () => {
  const calc = new FinanceCalculator(
    reader({
      cashFlows: [
        { id: "a", type: "income", date: "2026-01-05", amount: 1, category: "x" },
        { id: "b", type: "expense", date: "2026-03-05", amount: 2, category: "x" },
        { id: "c", type: "expense", date: "2026-02-05", amount: 3, category: "x" },
      ],
    }),
  );
  const rows = calc.getCashFlowRecordsForRange({
    start: "2026-01",
    end: "2026-02",
  });

  assert.deepEqual(rows.map((r) => r.id), ["c", "a"]);
});

// ------------------------------------------------------------------ home view

test("getHomeView uses the latest snapshot and its allocation", () => {
  const calc = new FinanceCalculator(
    reader({
      snapshots: [
        snapshot("2026-01", { 股票: 100 }),
        snapshot("2026-02", { 股票: 150, 现金: 50 }),
      ],
    }),
  );
  const home = calc.getHomeView(
    [{ category: "股票", targetPercent: 60 }],
    "2026-03",
  );

  assert.equal(home.month, "2026-02");
  assert.equal(home.snapshot.month, "2026-02");
  assert.equal(home.metrics.totalAssets, 200);
  assert.equal(home.metrics.asOfMonth, "2026-02");
  assert.ok(home.allocation.length >= 1);
  assert.equal(
    home.allocation.reduce((sum, row) => sum + row.amount, 0),
    200,
  );
});

test("getHomeView falls back to the given month when there is no snapshot", () => {
  const home = new FinanceCalculator(reader()).getHomeView([], "2026-05");

  assert.equal(home.month, "2026-05");
  assert.equal(home.snapshot, undefined);
  assert.equal(home.metrics.totalAssets, 0);
  assert.equal(home.metrics.asOfMonth, null);
  assert.deepEqual(home.allocation, []);
});

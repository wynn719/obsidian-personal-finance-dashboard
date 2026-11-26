/**
 * Integration test over the real fixture vault.
 *
 * Unit tests cover each module with synthetic data; this one locks the
 * storage → parser → calculator pipeline against `fixture/Finance/*.md`
 * (16 snapshots across 2025/2026, 45 cash flows, 18 dividends, 6 holdings and
 * the Misc.md signal caches).
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const bundle = await import(process.env.FINANCE_BUNDLE);
const { DataStore, FinanceCalculator, DEFAULT_SETTINGS } = bundle;

function fixtureText(name) {
  return readFileSync(
    fileURLToPath(new URL(`../../fixture/Finance/${name}`, import.meta.url)),
    "utf8",
  );
}

function createAdapter(files) {
  return {
    async exists(path) {
      return path === "Finance" || files.has(path);
    },
    async read(path) {
      return files.get(path) ?? "";
    },
    async write(path, data) {
      files.set(path, data);
    },
    async mkdir() {},
    async list(path) {
      const prefix = path.endsWith("/") ? path : `${path}/`;
      return {
        files: [...files.keys()].filter((key) => key.startsWith(prefix)),
        folders: [],
      };
    },
  };
}

function fixtureFiles() {
  return new Map([
    ["Finance/2025.md", fixtureText("2025.md")],
    ["Finance/2026.md", fixtureText("2026.md")],
    ["Finance/Misc.md", fixtureText("Misc.md")],
  ]);
}

async function loadStore(files = fixtureFiles()) {
  const plugin = {
    app: { vault: { adapter: createAdapter(files), on: () => ({}) } },
  };
  const store = new DataStore(plugin, "Finance", "Finance/Misc.md");
  await store.load();
  await store.loadMisc();
  return store;
}

const store = await loadStore();
const calculator = new FinanceCalculator(store);

function close(actual, expected, epsilon = 1e-6) {
  assert.ok(
    Math.abs(actual - expected) < epsilon,
    `expected ${expected}, got ${actual}`,
  );
}

// ------------------------------------------------------------ parsed fixture

test("fixture parses every year plus the Misc file", () => {
  const snapshots = store.getAllSnapshots();

  assert.equal(snapshots.length, 16);
  assert.equal(snapshots[0].month, "2025-01");
  assert.equal(snapshots.at(-1).month, "2026-04");
  assert.equal(snapshots.at(-1).totalAssets, 4679280);
  assert.equal(store.getAllCashFlowRecords().length, 45);
  assert.equal(store.getAllDividendRecords().length, 18);
  assert.equal(store.getHoldings().length, 6);
  assert.equal(store.getRecurringExpenses().length, 0);

  // Misc.md caches
  assert.equal(store.getDividendYields().length, 9);
  assert.equal(store.getEtfPremiums().length, 16);
  assert.ok(store.getIndexSignal());
  assert.equal(store.getIndexSignal().close, 11495.63);
});

// -------------------------------------------------------------- period views

test("period metrics anchor on the period-end snapshot", () => {
  const metrics = calculator.getPeriodMetrics({
    start: "2026-01",
    end: "2026-04",
  });

  assert.equal(metrics.totalAssets, 4679280);
  assert.equal(metrics.asOfMonth, "2026-04");
  assert.equal(metrics.momChange, 4679280 - 4434801);
  close(metrics.momPercent, ((4679280 - 4434801) / 4434801) * 100);
  assert.equal(metrics.periodSurplus, metrics.periodIncome - metrics.periodExpense);
});

test("a period without snapshots does not borrow an older total", () => {
  const metrics = calculator.getPeriodMetrics({
    start: "2027-01",
    end: "2027-03",
  });

  assert.equal(metrics.totalAssets, 0);
  assert.equal(metrics.asOfMonth, null);
});

test("monthly overview walks the fixture months in order", () => {
  const rows = calculator.getMonthlyOverview(DEFAULT_SETTINGS, {
    start: "2026-01",
    end: "2026-04",
  });

  assert.deepEqual(
    rows.map((r) => r.month),
    ["2026-01", "2026-02", "2026-03", "2026-04"],
  );
  assert.equal(rows[0].totalAssets, 4611306);
  assert.equal(rows.at(-1).totalAssets, 4679280);
});

test("asset allocation sums back to the snapshot total", () => {
  const rows = calculator.getAllocationRows(
    "2026-04",
    DEFAULT_SETTINGS.targetAllocations,
  );
  const total = rows.reduce((sum, row) => sum + row.amount, 0);

  assert.equal(total, 4679280);
  // Every actual category should come with a current percent that adds up
  close(
    rows.reduce((sum, row) => sum + row.currentPercent, 0),
    100,
    1e-6,
  );
});

test("dividend summary groups the fixture records without losing money", () => {
  const range = { start: "2025-01", end: "2025-12" };
  const { rows, grandTotal } = calculator.getDividendSummaryForRange(range);
  const expected = store
    .getDividendRecordsInRange(range)
    .reduce((sum, record) => sum + record.amount, 0);

  assert.ok(rows.length > 0);
  assert.equal(grandTotal, expected);
  close(
    rows.reduce((sum, row) => sum + row.total, 0),
    grandTotal,
  );
});

// ------------------------------------------------------------- holdings view

test("holdings view matches the repository total and weights 100%", () => {
  const view = calculator.getHoldingsView("CNY");

  assert.equal(view.rows.length, 6);
  assert.equal(view.total, store.getTotalHoldingsAmount("CNY"));
  close(
    view.rows.reduce((sum, row) => sum + row.weight, 0),
    100,
    1e-6,
  );
  // 茅台 is the priciest fixture holding: 600519 quote drives its value
  const maotai = view.rows.find((row) => row.holding.symbol === "600519");
  assert.equal(maotai.value, 60671.36);
});

// ----------------------------------------------------------- cross-year data

test("cash flow records are filtered by period and sorted newest first", () => {
  const rows = calculator.getCashFlowRecordsForRange({
    start: "2025-12",
    end: "2026-02",
  });

  assert.ok(rows.length > 0);
  for (let i = 1; i < rows.length; i++) {
    assert.ok(rows[i - 1].date >= rows[i].date);
  }
  for (const row of rows) {
    assert.ok(row.date >= "2025-12-01" && row.date <= "2026-02-31");
  }
});

test("home view is anchored on the latest fixture snapshot", () => {
  const home = calculator.getHomeView(
    DEFAULT_SETTINGS.targetAllocations,
    "2026-05",
  );

  assert.equal(home.month, "2026-04");
  assert.equal(home.snapshot.month, "2026-04");
  assert.equal(home.metrics.totalAssets, 4679280);
  assert.equal(
    home.allocation.reduce((sum, row) => sum + row.amount, 0),
    4679280,
  );
});

test("the fixture has no recurring rules, so the view is empty", () => {
  const view = calculator.getRecurringView(
    { start: "2025-01", end: "2026-12" },
    "2026-11-26",
  );
  assert.deepEqual(view.rows, []);
  assert.equal(view.periodTotal, 0);
});

// ------------------------------------------------------- save/reload symmetry

test("saving the parsed fixture and reloading preserves every record", async () => {
  const files = fixtureFiles();
  const first = await loadStore(files);

  for (const year of ["2025", "2026"]) {
    await first.switchYear(year);
    await first.save();
  }
  await first.saveMisc();

  const second = await loadStore(files);
  const shape = (s) => ({
    snapshots: s.getAllSnapshots().map((x) => `${x.month}:${x.totalAssets}`),
    // ids are not persisted in the Markdown tables — they regenerate on parse
    cashFlows: s
      .getAllCashFlowRecords()
      .map((x) => `${x.date}:${x.type}:${x.category}:${x.amount}`),
    dividends: s
      .getAllDividendRecords()
      .map((x) => `${x.date}:${x.stockName}:${x.amount}`),
    holdings: s
      .getHoldings()
      .map((x) => `${x.symbol}:${x.shares}:${x.price}:${x.costPrice ?? ""}`),
    yields: s.getDividendYields().length,
    etfs: s.getEtfPremiums().length,
    signal: s.getIndexSignal()?.close ?? null,
  });

  assert.deepEqual(shape(second), shape(first));
});

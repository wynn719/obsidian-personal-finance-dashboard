import test from "node:test";
import assert from "node:assert/strict";

const bundle = await import(process.env.FINANCE_BUNDLE);
const { DataStore } = bundle;

const FILE_2025 = [
  "# Asset Snapshots",
  "",
  "## 2025-12",
  "",
  "| Category | Amount | Details |",
  "|----------|--------|---------|",
  "| A | 100 | |",
  "",
  "# Cash Flow Records",
  "",
  "| Date | Type | Category | Amount | Note |",
  "|------|------|----------|--------|------|",
  "| 2025-12-15 | income | salary | 10 | |",
  "",
  "# Dividend Records",
  "",
  "| Date | Stock | Amount | Note |",
  "|------|-------|--------|------|",
  "| 2025-12-20 | 甲 | 5 | |",
  "",
].join("\n");

const FILE_2026 = [
  "# Asset Snapshots",
  "",
  "## 2026-01",
  "",
  "| Category | Amount | Details |",
  "|----------|--------|---------|",
  "| A | 120 | |",
  "",
  "# Cash Flow Records",
  "",
  "| Date | Type | Category | Amount | Note |",
  "|------|------|----------|--------|------|",
  "| 2026-01-10 | income | salary | 20 | |",
  "",
  "# Dividend Records",
  "",
  "| Date | Stock | Amount | Note |",
  "|------|-------|--------|------|",
  "| 2026-01-20 | 乙 | 7 | |",
  "",
].join("\n");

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

async function createStore() {
  const files = new Map([
    ["Finance/2025.md", FILE_2025],
    ["Finance/2026.md", FILE_2026],
  ]);
  const adapter = createAdapter(files);
  const plugin = { app: { vault: { adapter, on: () => ({}) } } };
  const store = new DataStore(plugin, "Finance", "Finance/Misc.md");
  await store.load();
  return { store, files };
}

function makeSnapshot(month, amounts) {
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

test("loads every year and reads records across years", async () => {
  const { store } = await createStore();

  assert.deepEqual(
    store.getAllSnapshots().map((s) => s.month),
    ["2025-12", "2026-01"],
  );
  assert.equal(store.getSnapshotByMonth("2025-12").totalAssets, 100);
  assert.equal(store.getSnapshotByMonth("2026-01").totalAssets, 120);
  assert.equal(store.getCashFlowByMonth("2025-12").length, 1);
  assert.equal(store.getAllDividendRecords().length, 2);
  assert.deepEqual(store.getAvailableDataMonths(), ["2025-12", "2026-01"]);
});

test("adds a snapshot into a year that is not current", async () => {
  const { store, files } = await createStore();
  await store.addOrUpdateSnapshot(makeSnapshot("2027-01", { A: 200 }));

  assert.match(files.get("Finance/2027.md"), /## 2027-01/);
  assert.deepEqual(
    store.getAllSnapshots().map((s) => s.month),
    ["2025-12", "2026-01", "2027-01"],
  );
});

test("editing a snapshot month moves it across years without duplicates", async () => {
  const { store, files } = await createStore();
  const original = makeSnapshot("2027-01", { A: 200 });
  await store.addOrUpdateSnapshot(original);
  // Editing keeps the original id, only the month changes.
  await store.addOrUpdateSnapshot({
    ...original,
    month: "2027-02",
    categories: [{ category: "A", amount: 210 }],
    totalAssets: 210,
  });

  assert.match(files.get("Finance/2027.md"), /## 2027-02/);
  assert.doesNotMatch(files.get("Finance/2027.md"), /## 2027-01/);

  await store.addOrUpdateSnapshot({
    ...original,
    month: "2028-01",
    categories: [{ category: "A", amount: 220 }],
    totalAssets: 220,
  });

  assert.match(files.get("Finance/2028.md"), /## 2028-01/);
  assert.doesNotMatch(files.get("Finance/2027.md"), /## 2027-02/);
  assert.deepEqual(
    store.getAllSnapshots().map((s) => s.month),
    ["2025-12", "2026-01", "2028-01"],
  );
});

test("cash-flow records can be added, moved across years and deleted", async () => {
  const { store, files } = await createStore();
  const record = {
    id: "cf-cross",
    type: "expense",
    date: "2025-06-15",
    amount: 33,
    category: "餐饮",
  };

  await store.addCashFlow(record);
  assert.match(files.get("Finance/2025.md"), /2025-06-15/);

  await store.updateCashFlow({ ...record, date: "2026-06-15" });
  assert.doesNotMatch(files.get("Finance/2025.md"), /2025-06-15/);
  assert.match(files.get("Finance/2026.md"), /2026-06-15/);
  assert.equal(
    store.getAllCashFlowRecords().find((r) => r.id === "cf-cross").date,
    "2026-06-15",
  );

  await store.deleteCashFlow("cf-cross");
  assert.equal(
    store.getAllCashFlowRecords().some((r) => r.id === "cf-cross"),
    false,
  );
  assert.doesNotMatch(files.get("Finance/2026.md"), /2026-06-15/);
});

test("dividend records follow the same cross-year move/delete path", async () => {
  const { store, files } = await createStore();
  const record = {
    id: "dv-cross",
    date: "2025-06-20",
    stockName: "丙",
    amount: 11,
  };

  await store.addDividend(record);
  await store.updateDividend({ ...record, date: "2026-06-20" });
  assert.match(files.get("Finance/2026.md"), /2026-06-20/);
  assert.equal(
    store.getAllDividendRecords().find((r) => r.id === "dv-cross").date,
    "2026-06-20",
  );

  await store.deleteDividend("dv-cross");
  assert.equal(
    store.getAllDividendRecords().some((r) => r.id === "dv-cross"),
    false,
  );
});

test("deleteSnapshot and deleteCashFlowByMonth target the record's year", async () => {
  const { store, files } = await createStore();

  await store.deleteSnapshot("2025-12");
  assert.equal(store.getSnapshotByMonth("2025-12"), undefined);
  assert.doesNotMatch(files.get("Finance/2025.md"), /## 2025-12/);

  await store.deleteCashFlowByMonth("2026-01");
  assert.equal(store.getCashFlowByMonth("2026-01").length, 0);
  assert.doesNotMatch(files.get("Finance/2026.md"), /2026-01-10/);
});

test("quote refresh preserves the holding cost price", async () => {
  const { store, files } = await createStore();
  const holding = {
    id: "h-cost",
    name: "招商银行",
    amount: 0,
    symbol: "600036",
    shares: 100,
    currency: "CNY",
    fxRate: 1,
    costPrice: 35.5,
  };

  await store.addHolding(holding);
  await store.updateHoldingQuotes([
    {
      id: holding.id,
      name: "招商银行",
      price: 42.8,
      changePercent: 1.2,
      currency: "CNY",
      fxRate: 1,
    },
  ]);

  const saved = store.getHoldings()[0];
  assert.equal(saved.costPrice, 35.5);
  assert.equal(saved.price, 42.8);
  assert.match(files.get("Finance/Misc.md"), /\| CostPrice \| UpdatedAt \|/);
  assert.match(files.get("Finance/Misc.md"), /\| 35\.5 \|/);
});

test("recurring expense rules live in Misc.md and never touch year files", async () => {
  const { store, files } = await createStore();
  const rule = {
    id: "rec-1",
    name: "订阅",
    amount: 68,
    category: "订阅",
    frequency: "monthly",
    startDate: "2026-01-15",
  };

  await store.addRecurringExpense(rule);
  assert.match(files.get("Finance/Misc.md"), /# Recurring Expenses/);
  assert.match(files.get("Finance/Misc.md"), /\| 2026-01-15 \| {2}\| {2}\|/);
  assert.equal(store.getRecurringExpenses().length, 1);
  assert.doesNotMatch(files.get("Finance/2026.md"), /订阅/);

  await store.updateRecurringExpense({
    ...rule,
    amount: 88,
    endDate: "2026-06-15",
  });
  assert.match(files.get("Finance/Misc.md"), /\| 88 \|/);
  assert.match(files.get("Finance/Misc.md"), /2026-06-15/);

  await store.deleteRecurringExpense("rec-1");
  assert.equal(store.getRecurringExpenses().length, 0);
  assert.doesNotMatch(files.get("Finance/Misc.md"), /订阅/);
});

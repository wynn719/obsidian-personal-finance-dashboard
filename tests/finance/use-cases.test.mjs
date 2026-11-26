import test from "node:test";
import assert from "node:assert/strict";

const bundle = await import(process.env.FINANCE_BUNDLE);
const {
  saveCashFlow,
  deleteCashFlow,
  saveDividend,
  saveRecurringExpense,
  deleteRecurringExpense,
  saveSnapshot,
  saveHolding,
  deleteHolding,
  deleteMonth,
} = bundle;

/** Run `fn` with console.error silenced (failure paths log on purpose). */
async function quietly(fn) {
  const original = console.error;
  console.error = () => {};
  try {
    return await fn();
  } finally {
    console.error = original;
  }
}

function errorKey(result) {
  return result.ok ? null : result.error.key;
}

// ---------------------------------------------------------------- cash flow

function cashFlowPort(overrides = {}) {
  const calls = [];
  return {
    calls,
    async addCashFlow(record) {
      calls.push(["add", record]);
    },
    async updateCashFlow(record) {
      calls.push(["update", record]);
    },
    async deleteCashFlow(id) {
      calls.push(["delete", id]);
    },
    ...overrides,
  };
}

const validCashFlow = {
  type: "income",
  date: "2026-11-15",
  amount: "1250.5",
  category: "工资",
  note: "",
};

test("saveCashFlow rejects an incomplete date first", async () => {
  const port = cashFlowPort();
  const result = await saveCashFlow(port, { ...validCashFlow, date: "" });
  assert.equal(errorKey(result), "modal.cashFlow.invalidDate");
  assert.equal(port.calls.length, 0);
});

test("saveCashFlow rejects zero, empty and non-numeric amounts", async () => {
  for (const amount of ["", "0", "-5", "abc"]) {
    const result = await saveCashFlow(cashFlowPort(), {
      ...validCashFlow,
      amount,
    });
    assert.equal(errorKey(result), "modal.cashFlow.invalidAmount", amount);
  }
});

test("saveCashFlow rejects a missing category", async () => {
  const result = await saveCashFlow(cashFlowPort(), {
    ...validCashFlow,
    category: "   ",
  });
  assert.equal(errorKey(result), "modal.cashFlow.invalidCategory");
});

test("saveCashFlow creates a record and reports the income notice", async () => {
  const port = cashFlowPort();
  const result = await saveCashFlow(port, validCashFlow);

  assert.equal(result.ok, true);
  assert.equal(result.notice.key, "modal.cashFlow.savedIncome");
  assert.equal(result.value.type, "income");
  assert.equal(result.value.amount, 1250.5);
  assert.equal(result.value.note, undefined);
  assert.ok(result.value.id);
  assert.deepEqual(port.calls.map((c) => c[0]), ["add"]);
});

test("saveCashFlow updates in place and keeps the id", async () => {
  const port = cashFlowPort();
  const result = await saveCashFlow(port, {
    ...validCashFlow,
    type: "expense",
    existing: { id: "cf-1", type: "expense", date: "2026-11-01", amount: 1, category: "餐饮" },
  });

  assert.equal(result.ok, true);
  assert.equal(result.value.id, "cf-1");
  assert.equal(result.notice.key, "modal.cashFlow.savedExpense");
  assert.deepEqual(port.calls.map((c) => c[0]), ["update"]);
});

test("saveCashFlow reports a write failure instead of throwing", async () => {
  const port = cashFlowPort({
    async addCashFlow() {
      throw new Error("disk full");
    },
  });
  const result = await quietly(() => saveCashFlow(port, validCashFlow));
  assert.equal(errorKey(result), "modal.common.saveFailed");
});

test("deleteCashFlow surfaces write failures", async () => {
  const okPort = cashFlowPort();
  assert.equal((await deleteCashFlow(okPort, "cf-1")).ok, true);
  assert.deepEqual(okPort.calls, [["delete", "cf-1"]]);

  const badPort = cashFlowPort({
    async deleteCashFlow() {
      throw new Error("boom");
    },
  });
  const failed = await quietly(() => deleteCashFlow(badPort, "cf-1"));
  assert.equal(errorKey(failed), "modal.common.deleteFailed");
});

// ----------------------------------------------------------------- dividend

test("saveDividend trims the stock name and validates the amount", async () => {
  const port = {
    calls: [],
    async addDividend(record) {
      this.calls.push(["add", record]);
    },
    async updateDividend(record) {
      this.calls.push(["update", record]);
    },
  };

  const bad = await saveDividend(port, {
    date: "2026-11-15",
    stockName: "甲",
    amount: "0",
    note: "",
  });
  assert.equal(errorKey(bad), "modal.dividend.invalidAmount");

  const result = await saveDividend(port, {
    date: "2026-11-15",
    stockName: "  五粮液  ",
    amount: "88",
    note: "",
  });
  assert.equal(result.ok, true);
  assert.equal(result.value.stockName, "五粮液");
  assert.equal(result.notice.key, "modal.dividend.saved");
});

test("saveDividend rejects an empty name and a missing date", async () => {
  const port = { async addDividend() {}, async updateDividend() {} };
  assert.equal(
    errorKey(
      await saveDividend(port, {
        date: "2026-11-15",
        stockName: " ",
        amount: "1",
        note: "",
      }),
    ),
    "modal.dividend.invalidStockName",
  );
  assert.equal(
    errorKey(
      await saveDividend(port, {
        date: "",
        stockName: "甲",
        amount: "1",
        note: "",
      }),
    ),
    "modal.dividend.invalidDate",
  );
});

// --------------------------------------------------------- recurring expense

function recurringPort() {
  const calls = [];
  return {
    calls,
    async addRecurringExpense(rule) {
      calls.push(["add", rule]);
    },
    async updateRecurringExpense(rule) {
      calls.push(["update", rule]);
    },
    async deleteRecurringExpense(id) {
      calls.push(["delete", id]);
    },
  };
}

const validRule = {
  name: "iCloud",
  amount: "12.346",
  category: "订阅",
  frequency: "monthly",
  startDate: "2026-01-15",
  endDate: "",
  note: "",
};

test("saveRecurringExpense rejects an end date before the start date", async () => {
  const result = await saveRecurringExpense(recurringPort(), {
    ...validRule,
    startDate: "2026-05-10",
    endDate: "2026-05-09",
  });
  assert.equal(errorKey(result), "modal.recurring.invalidEndDate");
});

test("saveRecurringExpense rejects an invalid start date", async () => {
  const result = await saveRecurringExpense(recurringPort(), {
    ...validRule,
    startDate: "2026-02-30",
  });
  assert.equal(errorKey(result), "modal.recurring.invalidStartDate");
});

test("saveRecurringExpense rounds the amount to cents and trims text", async () => {
  const port = recurringPort();
  const result = await saveRecurringExpense(port, {
    ...validRule,
    name: "  iCloud  ",
    note: "  每月  ",
  });

  assert.equal(result.ok, true);
  assert.equal(result.value.amount, 12.35);
  assert.equal(result.value.name, "iCloud");
  assert.equal(result.value.note, "每月");
  assert.equal(result.value.endDate, undefined);
  assert.equal(result.notice.key, "modal.recurring.saved");
  assert.equal(port.calls.length, 1);
});

test("deleteRecurringExpense requires a successful write", async () => {
  const port = recurringPort();
  assert.equal((await deleteRecurringExpense(port, "r-1")).ok, true);

  const bad = recurringPort();
  bad.deleteRecurringExpense = async () => {
    throw new Error("boom");
  };
  const failed = await quietly(() => deleteRecurringExpense(bad, "r-1"));
  assert.equal(errorKey(failed), "modal.common.deleteFailed");
});

// ----------------------------------------------------------------- snapshot

function snapshotPort() {
  const calls = [];
  return {
    calls,
    async addOrUpdateSnapshot(snapshot) {
      calls.push(snapshot);
    },
  };
}

test("saveSnapshot validates the month format", async () => {
  const result = await saveSnapshot(snapshotPort(), {
    month: "2026-11-01",
    note: "",
    categories: [],
  });
  assert.equal(errorKey(result), "modal.snapshot.invalidMonth");
});

test("saveSnapshot rejects a negative category amount and names the category", async () => {
  const result = await saveSnapshot(snapshotPort(), {
    month: "2026-11",
    note: "",
    categories: [
      { category: "现金", amount: "100", details: "" },
      { category: "股票", amount: "-1", details: "" },
    ],
  });
  assert.equal(errorKey(result), "modal.snapshot.invalidAmount");
  assert.deepEqual(result.error.params, { category: "股票" });
});

test("saveSnapshot sums categories, keeps details and reports the month", async () => {
  const port = snapshotPort();
  const result = await saveSnapshot(port, {
    month: "2026-11",
    note: "十一月",
    categories: [
      { category: "现金", amount: "100.5", details: "招商" },
      { category: "股票", amount: "200", details: "" },
      { category: "黄金", amount: "", details: "" },
    ],
  });

  assert.equal(result.ok, true);
  assert.equal(result.value.totalAssets, 300.5);
  assert.equal(result.value.categories[0].details, "招商");
  assert.equal(result.value.categories[1].details, undefined);
  assert.equal(result.value.categories[2].amount, 0);
  assert.deepEqual(result.notice, {
    key: "modal.snapshot.saved",
    params: { month: "2026-11" },
  });
  assert.equal(port.calls.length, 1);
});

// ------------------------------------------------------------------ holding

function holdingPort() {
  const calls = [];
  return {
    calls,
    async addHolding(holding) {
      calls.push(["add", holding]);
    },
    async updateHolding(holding) {
      calls.push(["update", holding]);
    },
    async deleteHolding(id) {
      calls.push(["delete", id]);
    },
  };
}

const existingHolding = {
  id: "h-1",
  name: "贵州茅台",
  symbol: "600519",
  shares: 100,
  currency: "CNY",
  fxRate: 1,
  amount: 60671.36,
  price: 606.71,
  costPrice: 400,
  priceChangePercent: 1.2,
  quoteTime: "2026-11-25T08:00:00.000Z",
};

test("saveHolding validates symbol, shares, cost and the resolved name", async () => {
  const base = {
    symbol: "600519",
    shares: "100",
    costPrice: "",
    name: "贵州茅台",
    currency: "CNY",
  };
  assert.equal(
    errorKey(await saveHolding(holdingPort(), { ...base, symbol: "  " })),
    "modal.holding.invalidSymbol",
  );
  assert.equal(
    errorKey(await saveHolding(holdingPort(), { ...base, shares: "0" })),
    "modal.holding.invalidShares",
  );
  assert.equal(
    errorKey(await saveHolding(holdingPort(), { ...base, costPrice: "abc" })),
    "modal.holding.invalidCostPrice",
  );
  assert.equal(
    errorKey(await saveHolding(holdingPort(), { ...base, name: "" })),
    "modal.holding.symbolNotFound",
  );
});

test("saveHolding preserves quote data when symbol and shares are unchanged", async () => {
  const result = await saveHolding(holdingPort(), {
    existing: existingHolding,
    symbol: "600519",
    shares: "100",
    costPrice: "400",
    name: "贵州茅台",
    currency: "CNY",
  });

  assert.equal(result.ok, true);
  assert.equal(result.value.id, "h-1");
  assert.equal(result.value.amount, 60671.36);
  assert.equal(result.value.price, 606.71);
  assert.equal(result.value.costPrice, 400);
  assert.equal(result.value.priceChangePercent, 1.2);
  assert.equal(result.value.quoteTime, existingHolding.quoteTime);
  assert.equal(result.notice.key, "modal.holding.saved");
});

test("saveHolding drops the previous instrument's data when the symbol changes", async () => {
  const result = await saveHolding(holdingPort(), {
    existing: existingHolding,
    symbol: "000858",
    shares: "100",
    costPrice: "80",
    name: "五粮液",
    currency: "CNY",
  });

  assert.equal(result.ok, true);
  assert.equal(result.value.costPrice, undefined);
  assert.equal(result.value.price, undefined);
  assert.equal(result.value.priceChangePercent, undefined);
  assert.equal(result.value.quoteTime, undefined);
  // amount is recomputed from shares × the last known price (old-form parity)
  assert.equal(result.value.amount, 60671);
});

test("saveHolding stores a new holding with no quote yet", async () => {
  const port = holdingPort();
  const result = await saveHolding(port, {
    symbol: "  600519 ",
    shares: "10",
    costPrice: "",
    name: "贵州茅台",
    currency: "CNY",
  });

  assert.equal(result.ok, true);
  assert.equal(result.value.symbol, "600519");
  assert.equal(result.value.fxRate, 1);
  assert.equal(result.value.amount, 0);
  assert.equal(result.value.price, undefined);
  assert.equal(result.value.costPrice, undefined);
  assert.deepEqual(port.calls.map((c) => c[0]), ["add"]);
});

test("saveHolding keeps the fx rate for a same-currency edit", async () => {
  const result = await saveHolding(holdingPort(), {
    existing: { ...existingHolding, currency: "USD", fxRate: 7.2 },
    symbol: "600519",
    shares: "100",
    costPrice: "",
    name: "贵州茅台",
    currency: "USD",
  });
  assert.equal(result.value.fxRate, 7.2);
});

test("deleteHolding surfaces write failures", async () => {
  const port = holdingPort();
  assert.equal((await deleteHolding(port, "h-1")).ok, true);
  assert.deepEqual(port.calls, [["delete", "h-1"]]);

  const bad = holdingPort();
  bad.deleteHolding = async () => {
    throw new Error("boom");
  };
  const failed = await quietly(() => deleteHolding(bad, "h-1"));
  assert.equal(errorKey(failed), "modal.common.deleteFailed");
});

// ------------------------------------------------------------- delete month

function monthPort({ snapshot, cashFlows = [], failSnapshot, failCashFlows } = {}) {
  const calls = [];
  return {
    calls,
    getSnapshotByMonth() {
      return snapshot;
    },
    getCashFlowByMonth() {
      return cashFlows;
    },
    async deleteSnapshot() {
      calls.push("snapshot");
      if (failSnapshot) throw new Error("boom");
    },
    async deleteCashFlowByMonth() {
      calls.push("cashflows");
      if (failCashFlows) throw new Error("boom");
    },
  };
}

test("deleteMonth removes the snapshot and the month's cash flows", async () => {
  const port = monthPort({ snapshot: { month: "2026-11" }, cashFlows: [{}] });
  const result = await deleteMonth(port, "2026-11");

  assert.equal(result.ok, true);
  assert.deepEqual(port.calls, ["snapshot", "cashflows"]);
  assert.deepEqual(result.value, {
    deletedSnapshot: true,
    deletedCashFlows: true,
  });
});

test("deleteMonth is a no-op when the month has no records", async () => {
  const port = monthPort();
  const result = await deleteMonth(port, "2026-11");

  assert.equal(result.ok, true);
  assert.deepEqual(port.calls, []);
  assert.deepEqual(result.value, {
    deletedSnapshot: false,
    deletedCashFlows: false,
  });
});

test("deleteMonth still deletes cash flows when the snapshot write fails", async () => {
  const port = monthPort({
    snapshot: { month: "2026-11" },
    cashFlows: [{}],
    failSnapshot: true,
  });
  const result = await quietly(() => deleteMonth(port, "2026-11"));

  assert.deepEqual(port.calls, ["snapshot", "cashflows"]);
  assert.equal(errorKey(result), "modal.common.deletePartial");
  assert.deepEqual(result.error.params, { month: "2026-11" });
});

test("deleteMonth reports a partial failure when only cash flows remain", async () => {
  const port = monthPort({ cashFlows: [{}], failCashFlows: true });
  const result = await quietly(() => deleteMonth(port, "2026-11"));
  assert.equal(errorKey(result), "modal.common.deletePartial");
});

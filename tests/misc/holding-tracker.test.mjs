import test from "node:test";
import assert from "node:assert/strict";

const bundle = await import(process.env.MISC_BUNDLE);
const {
  holdingReturnPct,
  buildHoldingTrackerRows,
  groupHoldingTrackerRows,
} = bundle;

function holding(overrides) {
  return {
    id: overrides.id ?? overrides.symbol,
    name: overrides.name ?? overrides.symbol,
    amount: 0,
    symbol: "600036",
    shares: 100,
    currency: "CNY",
    fxRate: 1,
    ...overrides,
  };
}

test("computes the price-only holding return", () => {
  const pct = holdingReturnPct(110, 100);
  assert.ok(pct !== null && Math.abs(pct - 10) < 1e-9);

  const loss = holdingReturnPct(95, 100);
  assert.ok(loss !== null && Math.abs(loss + 5) < 1e-9);
});

test("treats missing or invalid price/cost as no return", () => {
  assert.equal(holdingReturnPct(undefined, 100), null);
  assert.equal(holdingReturnPct(100, undefined), null);
  assert.equal(holdingReturnPct(100, 0), null);
  assert.equal(holdingReturnPct(100, -1), null);
  assert.equal(holdingReturnPct(0, 100), null);
  assert.equal(holdingReturnPct(-1, 100), null);
  assert.equal(holdingReturnPct(Number.NaN, 100), null);
});

test("builds rows sorted by return, with missing cost last", () => {
  const rows = buildHoldingTrackerRows([
    holding({ id: "a", name: "亏损", symbol: "000001", costPrice: 105, price: 100 }),
    holding({ id: "b", name: "无成本", symbol: "000002", price: 100 }),
    holding({ id: "c", name: "盈利", symbol: "000003", costPrice: 100, price: 120 }),
  ]);

  assert.deepEqual(
    rows.map((row) => row.name),
    ["盈利", "亏损", "无成本"],
  );
  assert.equal(rows[2].returnPct, null);
  assert.equal(rows[2].costPrice, undefined);
});

test("keeps native currency and quote fields on the row", () => {
  const rows = buildHoldingTrackerRows([
    holding({
      id: "hk",
      name: "腾讯控股",
      symbol: "00700",
      currency: "HKD",
      fxRate: 0.86,
      price: 440,
      costPrice: 400,
      quoteTime: "2026-11-25T02:30:00.000Z",
    }),
  ]);

  assert.equal(rows[0].currency, "HKD");
  assert.equal(rows[0].price, 440);
  assert.equal(rows[0].costPrice, 400);
  assert.equal(rows[0].quoteTime, "2026-11-25T02:30:00.000Z");
  assert.ok(rows[0].returnPct !== null && Math.abs(rows[0].returnPct - 10) < 1e-9);
});

test("groups rows into A-share / HK / US order and keeps per-group sorting", () => {
  const rows = buildHoldingTrackerRows([
    holding({ id: "a1", name: "A1", symbol: "600036", currency: "CNY", price: 120, costPrice: 100 }),
    holding({ id: "hk", name: "HK", symbol: "00700", currency: "HKD", price: 100, costPrice: 100 }),
    holding({ id: "us", name: "US", symbol: "AAPL", currency: "USD", price: 90, costPrice: 100 }),
    holding({ id: "a2", name: "A2", symbol: "000858", currency: "CNY", price: 110, costPrice: 100 }),
  ]);

  const groups = groupHoldingTrackerRows(rows);

  assert.deepEqual(
    groups.map((group) => group.market),
    ["CN", "HK", "US"],
  );
  assert.deepEqual(
    groups[0].rows.map((row) => row.name),
    ["A1", "A2"],
  );
  assert.deepEqual(
    groups[1].rows.map((row) => row.name),
    ["HK"],
  );
  assert.deepEqual(
    groups[2].rows.map((row) => row.name),
    ["US"],
  );
});

test("omits markets with no holdings instead of rendering empty groups", () => {
  const rows = buildHoldingTrackerRows([
    holding({ id: "a1", name: "A1", symbol: "600036", currency: "CNY", price: 100, costPrice: 100 }),
  ]);

  const groups = groupHoldingTrackerRows(rows);

  assert.deepEqual(
    groups.map((group) => group.market),
    ["CN"],
  );
});

test("marks cost <= 0 as recovered and sorts those rows by holding P/L", () => {
  const rows = buildHoldingTrackerRows([
    holding({ id: "a", name: "回本A", symbol: "600036", costPrice: -80, price: 15, shares: 10 }),
    holding({ id: "b", name: "回本B", symbol: "000858", costPrice: 0, price: 20, shares: 10 }),
    holding({ id: "c", name: "盈利", symbol: "600519", costPrice: 100, price: 120, shares: 10 }),
    holding({ id: "d", name: "无成本", symbol: "601088", price: 100, shares: 10 }),
  ]);

  assert.deepEqual(
    rows.map((row) => row.name),
    ["盈利", "回本A", "回本B", "无成本"],
  );

  const recoveredA = rows[1];
  assert.equal(recoveredA.costPrice, -80);
  assert.equal(recoveredA.costRecovered, true);
  assert.equal(recoveredA.returnPct, null);
  assert.equal(recoveredA.holdingPnl, 950);

  const recoveredB = rows[2];
  assert.equal(recoveredB.costPrice, 0);
  assert.equal(recoveredB.costRecovered, true);
  assert.equal(recoveredB.returnPct, null);
  assert.equal(recoveredB.holdingPnl, 200);

  assert.equal(rows[3].costRecovered, false);
  assert.equal(rows[3].costPrice, undefined);
});

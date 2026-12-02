import test from "node:test";
import assert from "node:assert/strict";

const bundle = await import(process.env.MARKET_BUNDLE);
const { mapEmRecord, computeTtmDividend, priceAtYield } = bundle;

/** A dividend record as the East Money API returns it (post-mapping shape). */
function rec(overrides = {}) {
  return {
    code: "600519",
    cashPer10: 30,
    exDate: "2025-06-20",
    reportDate: "2024-12-31",
    progress: "实施分配",
    ...overrides,
  };
}

// ---------------------------------------------------------------- mapping

test("mapEmRecord normalizes the East Money row", () => {
  const mapped = mapEmRecord({
    SECURITY_CODE: " 600519 ",
    PRETAX_BONUS_RMB: "30.15",
    EX_DIVIDEND_DATE: "2025-06-20 00:00:00",
    REPORT_DATE: "2024-12-31 00:00:00",
    ASSIGN_PROGRESS: "实施分配",
  });

  assert.deepEqual(mapped, {
    code: "600519",
    cashPer10: 30.15,
    exDate: "2025-06-20",
    reportDate: "2024-12-31",
    progress: "实施分配",
  });
});

test("mapEmRecord nulls malformed dates, cash and progress", () => {
  const mapped = mapEmRecord({
    SECURITY_CODE: "",
    PRETAX_BONUS_RMB: null,
    EX_DIVIDEND_DATE: "2025/06/20",
    REPORT_DATE: "",
    ASSIGN_PROGRESS: "   ",
  });

  assert.equal(mapped.code, "");
  assert.equal(mapped.cashPer10, null);
  assert.equal(mapped.exDate, null);
  assert.equal(mapped.reportDate, null);
  assert.equal(mapped.progress, null);
});

// ------------------------------------------------------------------- TTM

test("annual-only rule uses the implemented annual dividend", () => {
  const result = computeTtmDividend([rec()]);

  assert.equal(result.divType, "annual");
  assert.equal(result.annualPeriod, "2024-12-31");
  assert.equal(result.interimPeriod, undefined);
  assert.equal(result.ttmPerShare, 3);
  assert.equal(result.pendingAnnual, undefined);
});

test("annual + interim sums both per-share amounts", () => {
  const result = computeTtmDividend([
    rec(),
    rec({
      cashPer10: 10,
      exDate: "2025-10-15",
      reportDate: "2025-06-30",
    }),
  ]);

  assert.equal(result.divType, "semi");
  assert.equal(result.annualPeriod, "2024-12-31");
  assert.equal(result.interimPeriod, "2025-06-30");
  assert.equal(result.ttmPerShare, 4);
});

test("the most recent interim report wins", () => {
  const result = computeTtmDividend([
    rec(),
    rec({
      cashPer10: 8,
      exDate: "2024-09-01",
      reportDate: "2024-06-30",
    }),
    rec({
      cashPer10: 10,
      exDate: "2025-09-01",
      reportDate: "2025-06-30",
    }),
  ]);

  assert.equal(result.interimPeriod, "2025-06-30");
  assert.equal(result.ttmPerShare, 4);
});

test("a Q3 interim (09-30) also counts as semi", () => {
  const result = computeTtmDividend([
    rec(),
    rec({
      cashPer10: 20,
      exDate: "2025-12-01",
      reportDate: "2025-09-30",
    }),
  ]);

  assert.equal(result.divType, "semi");
  assert.equal(result.ttmPerShare, 5);
});

test("records that are not implemented distributions are ignored", () => {
  const result = computeTtmDividend([
    rec(),
    rec({
      cashPer10: 99,
      exDate: "2025-10-15",
      reportDate: "2025-06-30",
      progress: "董事会预案",
    }),
  ]);

  assert.equal(result.divType, "annual");
  assert.equal(result.ttmPerShare, 3);
});

test("records missing ex-date, report date or cash are ignored", () => {
  const result = computeTtmDividend([
    rec(),
    rec({ exDate: null }),
    rec({ reportDate: null }),
    rec({ cashPer10: null }),
  ]);

  assert.equal(result.ttmPerShare, 3);
});

test("a newer annual report period that is not implemented is flagged as pending", () => {
  const result = computeTtmDividend([
    rec(),
    rec({
      progress: "董事会预案",
      exDate: null,
      reportDate: "2025-12-31",
      cashPer10: 40,
    }),
  ]);

  assert.equal(result.annualPeriod, "2024-12-31");
  assert.equal(result.pendingAnnual, "2025-12-31");
});

test("no implemented annual record throws", () => {
  assert.throws(() => computeTtmDividend([]), /no implemented annual/);
  assert.throws(
    () => computeTtmDividend([rec({ progress: "董事会预案" })]),
    /no implemented annual/,
  );
});

// ------------------------------------------------------ target price @ yield

test("priceAtYield at 5% uses the TTM per-share dividend", () => {
  // 大秦铁路实时缓存：0.2218 / 5% = 4.436 → 4.44
  assert.equal(priceAtYield(0.2218, 5), 4.44);
});

test("priceAtYield rounds once at two decimals", () => {
  assert.equal(priceAtYield(0.22177, 5), 4.44);
  assert.equal(priceAtYield(2.016, 5), 40.32);
});

test("priceAtYield keeps the annual-only definition", () => {
  assert.equal(priceAtYield(0.28, 5), 5.6);
});

test("priceAtYield returns null without a usable dividend or yield", () => {
  assert.equal(priceAtYield(0, 5), null);
  assert.equal(priceAtYield(-0.1, 5), null);
  assert.equal(priceAtYield(NaN, 5), null);
  assert.equal(priceAtYield(0.2, 0), null);
});

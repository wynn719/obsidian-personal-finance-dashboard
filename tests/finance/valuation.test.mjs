import test from "node:test";
import assert from "node:assert/strict";

const bundle = await import(process.env.FINANCE_BUNDLE);
const { convertCurrency, holdingMarketValue, totalHoldingValue } = bundle;

test("same-currency conversion is an identity", () => {
  assert.equal(convertCurrency(1234.56, "CNY", "CNY", 7.2), 1234.56);
  assert.equal(convertCurrency(99, "USD", "USD", 0), 99);
});

test("converts via the CNY rate in both directions", () => {
  assert.equal(convertCurrency(720, "CNY", "USD", 7.2), 100);
  assert.equal(convertCurrency(100, "USD", "CNY", 7.2), 720);
  assert.equal(convertCurrency(100, "HKD", "CNY", 0.92), 92);
});

test("treats a non-positive fxRate as 1 instead of producing NaN/Infinity", () => {
  assert.equal(convertCurrency(100, "USD", "CNY", 0), 100);
  assert.equal(convertCurrency(100, "USD", "CNY", -3), 100);
  assert.ok(Number.isFinite(convertCurrency(100, "CNY", "USD", 0)));
});

test("holdingMarketValue prefers shares × price over the stored amount", () => {
  const h = {
    amount: 1,
    shares: 47,
    price: 1290.88,
    currency: "CNY",
    fxRate: 1,
  };
  // 47 × 1290.88 = 60671.360000000004 — must not leak float artifacts
  assert.equal(holdingMarketValue(h), 60671.36);
});

test("holdingMarketValue falls back to amount before the first quote refresh", () => {
  const h = { amount: 5000, currency: "CNY", fxRate: 1 };
  assert.equal(holdingMarketValue(h), 5000);
});

test("holdingMarketValue converts a foreign-currency holding", () => {
  const h = { amount: 100, currency: "USD", fxRate: 7.2 };
  assert.equal(holdingMarketValue(h), 720);
  assert.equal(holdingMarketValue(h, "USD"), 100);
});

test("totalHoldingValue sums every holding in the display currency", () => {
  const holdings = [
    { amount: 100, currency: "CNY", fxRate: 1 },
    { amount: 10, currency: "USD", fxRate: 7 },
  ];
  assert.equal(totalHoldingValue(holdings), 170);
  assert.equal(totalHoldingValue([]), 0);
});

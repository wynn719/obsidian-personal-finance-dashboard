import test from "node:test";
import assert from "node:assert/strict";

const bundle = await import(process.env.FINANCE_BUNDLE);
const {
  generateId,
  roundAmount,
  formatCurrency,
  formatCurrencyCompact,
  formatPercent,
  formatChange,
  formatTurnoverYi,
  getCurrentMonth,
  getCurrentDate,
  getCurrentYear,
  formatClockTime,
  setLocale,
} = bundle;

// --------------------------------------------------------------------- ids

test("generateId produces distinct non-empty ids", () => {
  const ids = new Set(Array.from({ length: 50 }, () => generateId()));
  assert.equal(ids.size, 50);
  for (const id of ids) {
    assert.match(id, /^[a-z0-9]+$/);
  }
});

// ----------------------------------------------------------------- rounding

test("roundAmount removes binary float artifacts", () => {
  assert.equal(roundAmount(60671.360000000004), 60671.36);
  assert.equal(roundAmount(0.1 + 0.2), 0.3);
  assert.equal(roundAmount(47 * 1290.88), 60671.36);
  assert.equal(roundAmount(1234.5678), 1234.57);
});

test("roundAmount honours the decimals argument", () => {
  assert.equal(roundAmount(1.23456, 4), 1.2346);
  assert.equal(roundAmount(1.5, 0), 2);
});

test("roundAmount passes non-finite values through untouched", () => {
  assert.ok(Number.isNaN(roundAmount(NaN)));
  assert.equal(roundAmount(Infinity), Infinity);
});

// ---------------------------------------------------------------- formatting

test("formatCurrency uses zh-CN grouping and no decimals", () => {
  assert.match(formatCurrency(1234), /^1,234$/);
  assert.match(formatCurrency(1234567), /^1,234,567$/);
});

test("formatCurrencyCompact uses 万 in Chinese", () => {
  setLocale("zh");
  assert.equal(formatCurrencyCompact(123456), "12.35万");
  assert.equal(formatCurrencyCompact(100000), "10万");
  assert.equal(formatCurrencyCompact(1200000), "120万");
  assert.equal(formatCurrencyCompact(-123456), "-12.35万");
  // Below the threshold it falls back to the standard formatter
  assert.equal(formatCurrencyCompact(99999), formatCurrency(99999));
});

test("formatCurrencyCompact uses k in English", () => {
  setLocale("en");
  assert.equal(formatCurrencyCompact(123456), "123.5k");
  assert.equal(formatCurrencyCompact(100000), "100k");
  assert.equal(formatCurrencyCompact(-123456), "-123.5k");
  assert.equal(formatCurrencyCompact(1500), formatCurrency(1500));
});

test("formatCurrencyCompact respects a custom threshold", () => {
  setLocale("en");
  assert.equal(formatCurrencyCompact(2000, 1000), "2k");
  assert.equal(formatCurrencyCompact(999, 1000), formatCurrency(999));
});

test("formatPercent and formatChange only sign positive values", () => {
  assert.equal(formatPercent(1.234), "+1.23%");
  assert.equal(formatPercent(-1.234), "-1.23%");
  assert.equal(formatPercent(0), "0.00%");
  assert.equal(formatChange(1234), `+${formatCurrency(1234)}`);
  assert.equal(formatChange(-1234), formatCurrency(-1234));
});

test("formatClockTime returns local HH:mm and tolerates junk", () => {
  assert.equal(formatClockTime(undefined), "");
  assert.equal(formatClockTime(""), "");
  assert.equal(formatClockTime("not-a-date"), "");
  assert.match(formatClockTime("2026-11-26T02:05:00.000Z"), /^\d{2}:\d{2}$/);
});

// --------------------------------------------------------------------- dates

test("current date helpers use the documented formats", () => {
  assert.match(getCurrentMonth(), /^\d{4}-\d{2}$/);
  assert.match(getCurrentDate(), /^\d{4}-\d{2}-\d{2}$/);
  assert.match(getCurrentYear(), /^\d{4}$/);
  assert.equal(getCurrentDate().slice(0, 7), getCurrentMonth());
  assert.equal(getCurrentMonth().slice(0, 4), getCurrentYear());
});

test("formatTurnoverYi uses 万亿 / 亿 in Chinese", () => {
  setLocale("zh");
  assert.equal(formatTurnoverYi(18182.75), "1.82万亿");
  assert.equal(formatTurnoverYi(8354.37), "8354.4亿");
  assert.equal(formatTurnoverYi(447.39, "HKD"), "447.4亿港元");
  assert.equal(formatTurnoverYi(0), "0");
  assert.equal(formatTurnoverYi(NaN), "—");
});

test("formatTurnoverYi uses T / B in English", () => {
  setLocale("en");
  assert.equal(formatTurnoverYi(18182.75), "¥1.82T");
  assert.equal(formatTurnoverYi(8354.37), "¥835.4B");
  assert.equal(formatTurnoverYi(447.39, "HKD"), "HK$44.7B");
});

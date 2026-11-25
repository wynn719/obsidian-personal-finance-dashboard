import test from "node:test";
import assert from "node:assert/strict";

const bundle = await import(process.env.FINANCE_BUNDLE);
const {
  buildRecurringRows,
  isValidDateString,
  nextOccurrence,
  occurrencesInMonth,
  occurrencesInRange,
  recurringExpenseForMonth,
  recurringExpenseTotal,
  recurringStatus,
} = bundle;

function monthly(overrides = {}) {
  return {
    id: "r-monthly",
    name: "订阅",
    amount: 68,
    category: "订阅",
    frequency: "monthly",
    startDate: "2026-01-15",
    ...overrides,
  };
}

function weekly(overrides = {}) {
  return {
    id: "r-weekly",
    name: "健身",
    amount: 30,
    category: "健身",
    frequency: "weekly",
    startDate: "2026-01-05",
    ...overrides,
  };
}

test("monthly rules repeat on the same day of month", () => {
  assert.deepEqual(occurrencesInMonth(monthly(), "2026-01"), ["2026-01-15"]);
  assert.deepEqual(
    occurrencesInRange(monthly(), { start: "2026-01", end: "2026-03" }),
    ["2026-01-15", "2026-02-15", "2026-03-15"],
  );
  assert.equal(
    recurringExpenseTotal([monthly()], { start: "2026-01", end: "2026-03" }),
    204,
  );
  assert.equal(recurringExpenseForMonth([monthly()], "2025-12"), 0);
});

test("monthly rules clamp to the last day of shorter months", () => {
  const rule = monthly({ startDate: "2026-01-31" });

  assert.deepEqual(occurrencesInMonth(rule, "2026-02"), ["2026-02-28"]);
  assert.deepEqual(occurrencesInMonth(rule, "2026-04"), ["2026-04-30"]);
  assert.deepEqual(occurrencesInMonth(rule, "2028-02"), ["2028-02-29"]);
});

test("no charge before the first charge date or after the end date", () => {
  const rule = monthly({ startDate: "2026-02-15" });
  assert.deepEqual(occurrencesInMonth(rule, "2026-01"), []);
  assert.deepEqual(occurrencesInMonth(rule, "2026-02"), ["2026-02-15"]);

  const ended = monthly({ endDate: "2026-02-28" });
  assert.deepEqual(occurrencesInMonth(ended, "2026-03"), []);
  assert.equal(occurrencesInMonth(ended, "2026-02").length, 1);
});

test("weekly rules repeat every 7 days across month boundaries", () => {
  const rule = weekly();

  assert.deepEqual(occurrencesInMonth(rule, "2026-01"), [
    "2026-01-05",
    "2026-01-12",
    "2026-01-19",
    "2026-01-26",
  ]);
  assert.equal(occurrencesInMonth(rule, "2026-03").length, 5);
  assert.equal(
    recurringExpenseTotal([rule], { start: "2026-01", end: "2026-03" }),
    390,
  );
});

test("weekly rules stop after the end date", () => {
  const rule = weekly({ endDate: "2026-02-28" });

  assert.equal(
    occurrencesInRange(rule, { start: "2026-01", end: "2026-03" }).length,
    8,
  );
  assert.deepEqual(occurrencesInMonth(rule, "2026-03"), []);
  assert.equal(nextOccurrence(rule, "2026-03-01"), null);
  assert.equal(recurringStatus(rule, "2026-03-01"), "ended");
});

test("nextOccurrence finds the next charge on or after a date", () => {
  const rule = monthly({ startDate: "2026-01-31" });

  assert.equal(nextOccurrence(rule, "2026-02-01"), "2026-02-28");
  assert.equal(nextOccurrence(rule, "2026-04-01"), "2026-04-30");
  assert.equal(nextOccurrence(weekly(), "2026-01-20"), "2026-01-26");
});

test("status distinguishes upcoming, active and ended rules", () => {
  assert.equal(
    recurringStatus(monthly({ startDate: "2026-12-01" }), "2026-11-25"),
    "upcoming",
  );
  assert.equal(recurringStatus(monthly(), "2026-11-25"), "active");
  assert.equal(
    recurringStatus(monthly({ endDate: "2026-10-31" }), "2026-11-25"),
    "ended",
  );
});

test("ranges and rules can cross a year boundary", () => {
  const rule = monthly({ startDate: "2025-11-15" });
  assert.deepEqual(
    occurrencesInRange(rule, { start: "2026-01", end: "2026-02" }),
    ["2026-01-15", "2026-02-15"],
  );
});

test("buildRecurringRows sorts active rules first and totals each rule", () => {
  const rows = buildRecurringRows(
    [
      weekly({ endDate: "2026-02-28" }),
      monthly(),
      monthly({ id: "r-future", name: "新订阅", startDate: "2026-12-01" }),
    ],
    { start: "2026-01", end: "2026-03" },
    "2026-11-25",
  );

  assert.deepEqual(
    rows.map((row) => [row.rule.name, row.status]),
    [
      ["订阅", "active"],
      ["新订阅", "upcoming"],
      ["健身", "ended"],
    ],
  );
  assert.equal(rows[0].periodTotal, 204);
  assert.equal(rows[1].periodTotal, 0);
  assert.equal(rows[2].periodTotal, 240);
  assert.deepEqual(rows[2].occurrences.length, 8);
});

test("invalid dates never produce charges", () => {
  assert.equal(isValidDateString("2026-02-30"), false);
  assert.equal(isValidDateString("2026-02-28"), true);
  assert.deepEqual(
    occurrencesInRange(monthly({ startDate: "2026-13-01" }), {
      start: "2026-01",
      end: "2026-12",
    }),
    [],
  );
});

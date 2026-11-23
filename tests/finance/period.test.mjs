import test from "node:test";
import assert from "node:assert/strict";

const bundle = await import(process.env.FINANCE_BUNDLE);
const {
  shiftMonth,
  normalizeRange,
  listMonths,
  quarterKeyOf,
  quarterRange,
  buildQuarterOptions,
  monthsInYear,
  latestMonth,
  yearsFromMonths,
  yearToDateRange,
  trailingMonthsRange,
  formatRangeLabel,
  resolvePeriodRange,
  daysInMonth,
  defaultDateInRange,
} = bundle;

const selection = (overrides = {}) => ({
  mode: "month",
  month: "2026-04",
  quarter: "2026-Q2",
  year: "2026",
  customStart: "2026-01",
  customEnd: "2026-04",
  ...overrides,
});

test("shiftMonth crosses year boundaries in both directions", () => {
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(shiftMonth("2026-11", -5), "2026-06");
  assert.equal(shiftMonth("2026-11", 0), "2026-11");
});

test("listMonths walks an inclusive range across years", () => {
  assert.deepEqual(listMonths({ start: "2025-11", end: "2026-02" }), [
    "2025-11",
    "2025-12",
    "2026-01",
    "2026-02",
  ]);
  assert.deepEqual(listMonths({ start: "2026-04", end: "2026-04" }), [
    "2026-04",
  ]);
});

test("normalizeRange swaps reversed bounds", () => {
  assert.deepEqual(normalizeRange({ start: "2026-11", end: "2026-02" }), {
    start: "2026-02",
    end: "2026-11",
  });
});

test("quarter helpers map months to quarters and back", () => {
  assert.equal(quarterKeyOf("2026-01"), "2026-Q1");
  assert.equal(quarterKeyOf("2026-04"), "2026-Q2");
  assert.equal(quarterKeyOf("2026-12"), "2026-Q4");
  assert.deepEqual(quarterRange("2026-Q2"), {
    start: "2026-04",
    end: "2026-06",
  });
  assert.equal(quarterRange("2026-Q5"), null);
  assert.deepEqual(
    buildQuarterOptions(["2025-11", "2026-02", "2026-03", "2026-11"]),
    ["2026-Q4", "2026-Q1", "2025-Q4"],
  );
});

test("year helpers filter and sort months", () => {
  const months = ["2025-09", "2025-12", "2026-03", "2026-11"];

  assert.deepEqual(monthsInYear(months, "2025"), ["2025-09", "2025-12"]);
  assert.equal(latestMonth(months), "2026-11");
  assert.equal(latestMonth([]), null);
  assert.deepEqual(yearsFromMonths(months), ["2026", "2025"]);
  assert.deepEqual(yearToDateRange("2026", months), {
    start: "2026-01",
    end: "2026-11",
  });
  assert.deepEqual(yearToDateRange("2024", months), {
    start: "2024-01",
    end: "2024-12",
  });
});

test("trailingMonthsRange ends at the latest data month", () => {
  assert.deepEqual(trailingMonthsRange("2026-04", 6), {
    start: "2025-11",
    end: "2026-04",
  });
  assert.deepEqual(trailingMonthsRange("2026-01", 6), {
    start: "2025-08",
    end: "2026-01",
  });
});

test("formatRangeLabel collapses a single month", () => {
  assert.equal(
    formatRangeLabel({ start: "2026-04", end: "2026-04" }),
    "2026-04",
  );
  assert.equal(
    formatRangeLabel({ start: "2026-01", end: "2026-04" }),
    "2026-01 ~ 2026-04",
  );
});

test("resolvePeriodRange covers all five modes", () => {
  const months = ["2025-11", "2025-12", "2026-01", "2026-02", "2026-03", "2026-04"];
  const fallback = "2026-04";

  assert.deepEqual(
    resolvePeriodRange(selection({ mode: "month", month: "2026-02" }), months, fallback),
    { start: "2026-02", end: "2026-02" },
  );
  assert.deepEqual(
    resolvePeriodRange(selection({ mode: "quarter", quarter: "2026-Q1" }), months, fallback),
    { start: "2026-01", end: "2026-03" },
  );
  assert.deepEqual(
    resolvePeriodRange(selection({ mode: "ytd", year: "2025" }), months, fallback),
    { start: "2025-01", end: "2025-12" },
  );
  assert.deepEqual(
    resolvePeriodRange(selection({ mode: "last6" }), months, fallback),
    { start: "2025-11", end: "2026-04" },
  );
  assert.deepEqual(
    resolvePeriodRange(
      selection({
        mode: "custom",
        customStart: "2026-03",
        customEnd: "2026-01",
      }),
      months,
      fallback,
    ),
    { start: "2026-01", end: "2026-03" },
  );
});

test("resolvePeriodRange falls back when a selection is empty", () => {
  assert.deepEqual(
    resolvePeriodRange(selection({ mode: "month", month: "" }), [], "2026-07"),
    { start: "2026-07", end: "2026-07" },
  );
  assert.deepEqual(
    resolvePeriodRange(selection({ mode: "last6" }), [], "2026-07"),
    { start: "2026-02", end: "2026-07" },
  );
});

test("defaultDateInRange keeps today inside the range, else clamps to end month", () => {
  assert.equal(
    defaultDateInRange({ start: "2026-01", end: "2026-04" }, "2026-03-12"),
    "2026-03-12",
  );
  assert.equal(
    defaultDateInRange({ start: "2025-01", end: "2025-02" }, "2026-03-12"),
    "2025-02-28",
  );
  assert.equal(
    defaultDateInRange({ start: "2024-01", end: "2024-02" }, "2026-03-12"),
    "2024-02-29",
  );
  assert.equal(daysInMonth("2026-04"), 30);
});

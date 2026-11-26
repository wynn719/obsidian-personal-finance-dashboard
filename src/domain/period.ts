/**
 * Dashboard statistics period.
 *
 * Pure range math shared by the store, calculator and the header period
 * selector. No obsidian imports so the unit tests can bundle it directly.
 *
 * A period is an inclusive month range in "YYYY-MM" format. The whole
 * "资产配置" tab uses it: point-in-time modules take the latest snapshot
 * at/before the range end, flow modules aggregate records inside the range.
 */

export type PeriodMode = "month" | "quarter" | "ytd" | "last6" | "custom";

export interface MonthRange {
  /** Inclusive start month, "YYYY-MM" */
  start: string;
  /** Inclusive end month, "YYYY-MM" */
  end: string;
}

export interface PeriodSelection {
  mode: PeriodMode;
  /** Selected month for "month" mode */
  month: string;
  /** Selected quarter for "quarter" mode, "YYYY-Qn" */
  quarter: string;
  /** Selected year for "ytd" mode */
  year: string;
  customStart: string;
  customEnd: string;
}

const pad2 = (value: number): string => String(value).padStart(2, "0");

/** Shift a "YYYY-MM" month by a number of months (negative = earlier) */
export function shiftMonth(month: string, delta: number): string {
  const [year, mon] = month.split("-").map(Number);
  if (!Number.isFinite(year) || !Number.isFinite(mon)) return month;

  const index = year * 12 + (mon - 1) + delta;
  const nextYear = Math.floor(index / 12);
  const nextMonth = ((index % 12) + 12) % 12;
  return `${nextYear}-${pad2(nextMonth + 1)}`;
}

/** Swap the bounds when the caller passed them backwards */
export function normalizeRange(range: MonthRange): MonthRange {
  return range.start <= range.end
    ? range
    : { start: range.end, end: range.start };
}

/** Every month in an inclusive range, ascending */
export function listMonths(range: MonthRange): string[] {
  const normalized = normalizeRange(range);
  const months: string[] = [];
  let current = normalized.start;
  // Guard against malformed input accidentally producing an endless loop
  for (let guard = 0; guard < 1200; guard++) {
    months.push(current);
    if (current === normalized.end) break;
    current = shiftMonth(current, 1);
  }
  return months;
}

/** "2026-11" → "2026-Q4" */
export function quarterKeyOf(month: string): string {
  const [year, mon] = month.split("-").map(Number);
  if (!Number.isFinite(year) || !Number.isFinite(mon)) return month;
  return `${year}-Q${Math.floor((mon - 1) / 3) + 1}`;
}

/** "2026-Q4" → 2026-10 … 2026-12 (inclusive) */
export function quarterRange(key: string): MonthRange | null {
  const match = /^(\d{4})-Q([1-4])$/.exec(key);
  if (!match) return null;

  const year = match[1];
  const quarter = Number(match[2]);
  return {
    start: `${year}-${pad2((quarter - 1) * 3 + 1)}`,
    end: `${year}-${pad2(quarter * 3)}`,
  };
}

/** Unique quarter keys that contain at least one data month, newest first */
export function buildQuarterOptions(months: readonly string[]): string[] {
  const keys = new Set<string>();
  for (const month of months) keys.add(quarterKeyOf(month));
  return Array.from(keys).sort((a, b) => b.localeCompare(a));
}

/** Snapshot/data months within a calendar year, ascending */
export function monthsInYear(
  months: readonly string[],
  year: string,
): string[] {
  return months
    .filter((month) => month.startsWith(`${year}-`))
    .sort((a, b) => a.localeCompare(b));
}

/** Latest month of a sorted-or-unsorted month list, or null when empty */
export function latestMonth(months: readonly string[]): string | null {
  if (months.length === 0) return null;
  const sorted = [...months].sort((a, b) => a.localeCompare(b));
  return sorted[sorted.length - 1];
}

/** Unique years that contain data, newest first */
export function yearsFromMonths(months: readonly string[]): string[] {
  const years = new Set<string>();
  for (const month of months) years.add(month.substring(0, 4));
  return Array.from(years).sort((a, b) => b.localeCompare(a));
}

/**
 * January 1st of `year` through the latest data month in that year.
 * Falls back to December when the year has no data at all.
 */
export function yearToDateRange(
  year: string,
  dataMonths: readonly string[],
): MonthRange {
  const inYear = monthsInYear(dataMonths, year);
  return {
    start: `${year}-01`,
    end: inYear.length > 0 ? inYear[inYear.length - 1] : `${year}-12`,
  };
}

/** The trailing `count` months ending at `endMonth` (inclusive) */
export function trailingMonthsRange(
  endMonth: string,
  count = 6,
): MonthRange {
  const span = Math.max(1, count);
  return { start: shiftMonth(endMonth, -(span - 1)), end: endMonth };
}

/** "2026-04" for a single month, otherwise "2026-01 ~ 2026-04" */
export function formatRangeLabel(range: MonthRange): string {
  const normalized = normalizeRange(range);
  return normalized.start === normalized.end
    ? normalized.start
    : `${normalized.start} ~ ${normalized.end}`;
}

/** Resolve the effective month range for a selection */
export function resolvePeriodRange(
  selection: PeriodSelection,
  dataMonths: readonly string[],
  fallbackMonth: string,
): MonthRange {
  const latest = latestMonth(dataMonths) ?? fallbackMonth;

  switch (selection.mode) {
    case "quarter":
      return (
        quarterRange(selection.quarter) ?? {
          start: selection.month || latest,
          end: selection.month || latest,
        }
      );
    case "ytd":
      return yearToDateRange(
        selection.year || latest.substring(0, 4),
        dataMonths,
      );
    case "last6":
      return trailingMonthsRange(latest, 6);
    case "custom":
      return normalizeRange({
        start: selection.customStart || shiftMonth(latest, -5),
        end: selection.customEnd || latest,
      });
    case "month":
    default:
      return {
        start: selection.month || latest,
        end: selection.month || latest,
      };
  }
}

/** Days in a "YYYY-MM" month */
export function daysInMonth(month: string): number {
  const [year, mon] = month.split("-").map(Number);
  if (!Number.isFinite(year) || !Number.isFinite(mon)) return 31;
  return new Date(year, mon, 0).getDate();
}

/**
 * A sensible default date for create-forms while a period is selected:
 * today when it falls inside the range, otherwise the last day of the
 * period's end month.
 */
export function defaultDateInRange(
  range: MonthRange,
  today: string,
): string {
  const normalized = normalizeRange(range);
  const todayMonth = today.substring(0, 7);
  if (todayMonth >= normalized.start && todayMonth <= normalized.end) {
    return today;
  }
  return `${normalized.end}-${pad2(daysInMonth(normalized.end))}`;
}

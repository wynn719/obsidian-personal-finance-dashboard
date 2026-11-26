/**
 * Recurring expense expansion (pure module, no obsidian import).
 *
 * Rules are virtual: they live in `Misc.md` and are expanded into individual
 * charges at read time. Weekly rules repeat every 7 days from `startDate`;
 * monthly rules fall on the same day-of-month, clamped to the last day of
 * shorter months (31 → 28/29/30).
 *
 * Date math uses UTC midnights so the result never depends on the local
 * timezone or daylight-saving transitions.
 */

import type { RecurringExpense } from "./models";
import {
  daysInMonth,
  listMonths,
  normalizeRange,
  shiftMonth,
  type MonthRange,
} from "./period";
import { roundAmount } from "../shared/money";

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;
const MAX_ITERATIONS = 1200;

export type RecurringStatus = "active" | "upcoming" | "ended";

export interface RecurringRow {
  rule: RecurringExpense;
  /** Charge dates inside the period, ascending */
  occurrences: string[];
  /** amount × occurrences.length */
  periodTotal: number;
  /** Closest charge on/after `today`; null when the rule has ended */
  nextDate: string | null;
  status: RecurringStatus;
}

const pad2 = (value: number): string => String(value).padStart(2, "0");

/** Strict "YYYY-MM-DD" → UTC midnight timestamp; null when invalid */
function toUtcDate(date: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const ts = Date.UTC(year, month - 1, day);
  const probe = new Date(ts);
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return ts;
}

function fromUtcDate(ts: number): string {
  const date = new Date(ts);
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(
    date.getUTCDate(),
  )}`;
}

/** True for a real calendar date in "YYYY-MM-DD" form */
export function isValidDateString(date: string): boolean {
  return toUtcDate(date) !== null;
}

/** First and last UTC instant of an inclusive month range */
function rangeBounds(range: MonthRange): { start: number; end: number } {
  const normalized = normalizeRange(range);
  const start = toUtcDate(`${normalized.start}-01`) ?? 0;
  const end =
    toUtcDate(`${normalized.end}-${pad2(daysInMonth(normalized.end))}`) ?? start;
  return { start, end };
}

/** Last charge day allowed by the rule (Infinity when there is no end date) */
function endLimit(rule: RecurringExpense): number {
  if (!rule.endDate) return Number.POSITIVE_INFINITY;
  return toUtcDate(rule.endDate) ?? Number.POSITIVE_INFINITY;
}

/**
 * Every charge date of one rule inside an inclusive month range.
 * Months before `startDate`, after `endDate`, or outside the range are empty.
 */
export function occurrencesInRange(
  rule: RecurringExpense,
  range: MonthRange,
): string[] {
  const startTs = toUtcDate(rule.startDate);
  if (startTs === null) return [];

  const bounds = rangeBounds(range);
  const limit = endLimit(rule);
  if (bounds.end < startTs || limit < bounds.start) return [];

  const dates: string[] = [];

  if (rule.frequency === "weekly") {
    // Jump straight to the first weekly charge at/after the range start.
    let candidate = startTs;
    if (candidate < bounds.start) {
      const weeks = Math.ceil((bounds.start - candidate) / WEEK_MS);
      candidate += weeks * WEEK_MS;
    }

    for (
      let guard = 0;
      guard < MAX_ITERATIONS &&
      candidate <= bounds.end &&
      candidate <= limit;
      guard++
    ) {
      dates.push(fromUtcDate(candidate));
      candidate += WEEK_MS;
    }
    return dates;
  }

  // Monthly: same day-of-month as startDate, clamped to the month length.
  const anchorDay = Number(rule.startDate.slice(8, 10));
  for (const month of listMonths(normalizeRange(range))) {
    const day = Math.min(anchorDay, daysInMonth(month));
    const candidate = toUtcDate(`${month}-${pad2(day)}`);
    if (candidate === null) continue;
    if (candidate < startTs) continue;
    if (candidate > limit) continue;
    if (candidate > bounds.end) break;
    dates.push(fromUtcDate(candidate));
  }
  return dates;
}

/** Charge dates of one rule inside a single month */
export function occurrencesInMonth(
  rule: RecurringExpense,
  month: string,
): string[] {
  return occurrencesInRange(rule, { start: month, end: month });
}

/** Sum of one rule's charges inside a single month */
export function recurringExpenseForRule(
  rule: RecurringExpense,
  month: string,
): number {
  return roundAmount(rule.amount * occurrencesInMonth(rule, month).length);
}

/** Sum of every rule's charges inside a single month */
export function recurringExpenseForMonth(
  rules: readonly RecurringExpense[],
  month: string,
): number {
  return roundAmount(
    rules.reduce((sum, rule) => sum + recurringExpenseForRule(rule, month), 0),
  );
}

/** Sum of every rule's charges inside an inclusive month range */
export function recurringExpenseTotal(
  rules: readonly RecurringExpense[],
  range: MonthRange,
): number {
  return roundAmount(
    rules.reduce(
      (sum, rule) => sum + rule.amount * occurrencesInRange(rule, range).length,
      0,
    ),
  );
}

/** Closest charge on/after `fromDate`; null once the rule has ended */
export function nextOccurrence(
  rule: RecurringExpense,
  fromDate: string,
): string | null {
  const startTs = toUtcDate(rule.startDate);
  const fromTs = toUtcDate(fromDate);
  if (startTs === null || fromTs === null) return null;

  const limit = endLimit(rule);

  if (rule.frequency === "weekly") {
    let candidate = startTs;
    if (candidate < fromTs) {
      const weeks = Math.ceil((fromTs - candidate) / WEEK_MS);
      candidate += weeks * WEEK_MS;
    }
    if (candidate < fromTs) candidate += WEEK_MS;
    if (candidate > limit) return null;
    return fromUtcDate(candidate);
  }

  const anchorDay = Number(rule.startDate.slice(8, 10));
  for (let offset = 0; offset < MAX_ITERATIONS; offset++) {
    const month = shiftMonth(fromDate.substring(0, 7), offset);
    const day = Math.min(anchorDay, daysInMonth(month));
    const candidate = toUtcDate(`${month}-${pad2(day)}`);
    if (candidate === null) continue;
    if (candidate < startTs || candidate < fromTs) continue;
    if (candidate > limit) return null;
    return fromUtcDate(candidate);
  }
  return null;
}

/** Current state of a rule relative to `today` */
export function recurringStatus(
  rule: RecurringExpense,
  today: string,
): RecurringStatus {
  const todayTs = toUtcDate(today);
  const startTs = toUtcDate(rule.startDate);
  const limit = endLimit(rule);

  if (todayTs === null) return "active";
  if (Number.isFinite(limit) && limit < todayTs) return "ended";
  if (startTs !== null && startTs > todayTs) return "upcoming";
  return "active";
}

const STATUS_ORDER: Record<RecurringStatus, number> = {
  active: 0,
  upcoming: 1,
  ended: 2,
};

/** Table rows for the recurring-expense card (active first, then by next charge) */
export function buildRecurringRows(
  rules: readonly RecurringExpense[],
  range: MonthRange,
  today: string,
): RecurringRow[] {
  const rows = rules.map<RecurringRow>((rule) => {
    const occurrences = occurrencesInRange(rule, range);
    return {
      rule,
      occurrences,
      periodTotal: roundAmount(rule.amount * occurrences.length),
      nextDate: nextOccurrence(rule, today),
      status: recurringStatus(rule, today),
    };
  });

  return rows.sort((a, b) => {
    const byStatus = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
    if (byStatus !== 0) return byStatus;

    const byNext = (a.nextDate ?? "9999-12-31").localeCompare(
      b.nextDate ?? "9999-12-31",
    );
    if (byNext !== 0) return byNext;

    return a.rule.name.localeCompare(b.rule.name);
  });
}

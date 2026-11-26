import { useState } from "react";
import type { DataStore } from "../../storage/finance-repository";
import {
  buildQuarterOptions,
  formatRangeLabel,
  latestMonth,
  normalizeRange,
  quarterKeyOf,
  resolvePeriodRange,
  shiftMonth,
  yearsFromMonths,
  type MonthRange,
  type PeriodMode,
  type PeriodSelection,
} from "../../domain/period";

export interface DashboardPeriodController {
  selection: PeriodSelection;
  range: MonthRange;
  rangeLabel: string;
  /** Selectable months (all years), newest first */
  monthOptions: string[];
  /** Selectable quarters containing data, newest first */
  quarterOptions: string[];
  /** Selectable years for the YTD picker, newest first */
  yearOptions: string[];
  /** Effective (validated) picker values */
  month: string;
  quarter: string;
  year: string;
  customStart: string;
  customEnd: string;
  setMode: (mode: PeriodMode) => void;
  setMonth: (month: string) => void;
  setQuarter: (quarter: string) => void;
  setYear: (year: string) => void;
  setCustomStart: (month: string) => void;
  setCustomEnd: (month: string) => void;
}

/**
 * Page-level statistics period for the whole "资产配置" tab.
 *
 * Month / quarter / year pickers span every loaded year, so the old standalone
 * year selector is no longer needed. Data changes are handled by falling back
 * to the newest valid option instead of resetting the user's mode.
 */
export function useDashboardPeriod(
  store: DataStore,
  fallbackMonth: string,
): DashboardPeriodController {
  const dataMonths = store.getAvailableDataMonths();
  const months = dataMonths.length > 0 ? dataMonths : [fallbackMonth];
  const latest = latestMonth(months) ?? fallbackMonth;
  const currentYear = String(new Date().getFullYear());

  // 资产配置默认年初至今：起点当年 01，终点落在该年最新数据月
  const [selection, setSelection] = useState<PeriodSelection>(() => ({
    mode: "ytd",
    month: latest,
    quarter: quarterKeyOf(latest),
    year: latest.substring(0, 4),
    customStart: shiftMonth(latest, -5),
    customEnd: latest,
  }));

  const monthOptions = [...months].sort((a, b) => b.localeCompare(a));
  const month = monthOptions.includes(selection.month)
    ? selection.month
    : monthOptions[0];

  const quarterOptions = buildQuarterOptions(months);
  const quarter = quarterOptions.includes(selection.quarter)
    ? selection.quarter
    : quarterOptions[0];

  const yearSet = new Set(yearsFromMonths(months));
  yearSet.add(currentYear);
  const yearOptions = Array.from(yearSet).sort((a, b) => b.localeCompare(a));
  const year = yearOptions.includes(selection.year)
    ? selection.year
    : yearOptions[0];

  const customStart =
    selection.customStart || shiftMonth(latest, -5);
  const customEnd = selection.customEnd || latest;

  const resolved = resolvePeriodRange(
    {
      ...selection,
      month,
      quarter,
      year,
      customStart,
      customEnd,
    },
    months,
    fallbackMonth,
  );
  const range = normalizeRange(resolved);

  return {
    selection,
    range,
    rangeLabel: formatRangeLabel(range),
    monthOptions,
    quarterOptions,
    yearOptions,
    month,
    quarter,
    year,
    customStart,
    customEnd,
    // Keep the contextual pickers in sync with the current period end when
    // switching modes: Q2 → Monthly lands on June, YTD 2025 → Monthly lands on
    // the year's latest data month, etc.
    setMode: (mode) =>
      setSelection((previous) => {
        switch (mode) {
          case "month":
            return { ...previous, mode, month: range.end };
          case "quarter":
            return {
              ...previous,
              mode,
              quarter: quarterKeyOf(range.end),
            };
          case "ytd":
            return {
              ...previous,
              mode,
              year: range.end.substring(0, 4),
            };
          default:
            return { ...previous, mode };
        }
      }),
    setMonth: (next) =>
      setSelection((previous) => ({ ...previous, month: next })),
    setQuarter: (next) =>
      setSelection((previous) => ({ ...previous, quarter: next })),
    setYear: (next) =>
      setSelection((previous) => ({ ...previous, year: next })),
    // Keep the raw inputs; resolvePeriodRange orders them for statistics and
    // the caption warns when the user picked the bounds backwards. Auto-
    // swapping here would silently move a bound while the user edits.
    setCustomStart: (next) =>
      setSelection((previous) => ({ ...previous, customStart: next })),
    setCustomEnd: (next) =>
      setSelection((previous) => ({ ...previous, customEnd: next })),
  };
}

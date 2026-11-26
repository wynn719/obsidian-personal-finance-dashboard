/**
 * Calendar helpers for "today". They read the system clock and are used by
 * forms (default dates) and the store (default year), so they stay free of
 * locale and formatting concerns.
 */

/** Get current month in YYYY-MM format */
export function getCurrentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

/** Get current date in YYYY-MM-DD format */
export function getCurrentDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/** Get current year as string */
export function getCurrentYear(): string {
  return String(new Date().getFullYear());
}

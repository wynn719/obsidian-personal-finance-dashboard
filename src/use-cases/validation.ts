/**
 * Field-level checks shared by the write use-cases.
 *
 * These return plain booleans so each use-case keeps its own guard order and
 * error keys — the messages are part of the UX and must stay stable.
 */

import { isValidDateString } from "../domain/recurring";

/** Trimmed non-empty text (names, categories, symbols). */
export function hasText(value: string): boolean {
  return value.trim().length > 0;
}

/** A complete, calendrically valid `YYYY-MM-DD` date. */
export function hasDate(value: string): boolean {
  return value.trim().length > 0 && isValidDateString(value);
}

/** A month key (`YYYY-MM`). */
export function hasMonth(value: string): boolean {
  return /^\d{4}-\d{2}$/.test(value);
}

/**
 * Parse a strictly positive amount; null when the field is empty, not a
 * number, or not positive. Mirrors the inline `parseFloat` guards the forms
 * used to carry.
 */
export function parsePositiveAmount(raw: string): number | null {
  const value = parseFloat(raw);
  return Number.isFinite(value) && value > 0 ? value : null;
}

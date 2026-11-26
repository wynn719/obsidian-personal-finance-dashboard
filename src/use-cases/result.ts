/**
 * Result type shared by every use-case.
 *
 * A use-case never shows UI: it returns either a typed failure carrying a
 * translation key, or success with an optional success message. The React
 * layer (`react/command-feedback.ts`) is the only place that turns this into
 * a `Notice`, which keeps validation and orchestration testable without
 * Obsidian.
 */

import type { TranslationKey } from "../locales/types";

export interface CommandMessage {
  key: TranslationKey;
  params?: Record<string, string | number>;
}

export type CommandResult<T = void> =
  | { ok: true; value: T; notice?: CommandMessage }
  | { ok: false; error: CommandMessage };

export function ok<T>(value: T, notice?: CommandMessage): CommandResult<T> {
  return { ok: true, value, notice };
}

export function fail<T = never>(
  key: TranslationKey,
  params?: Record<string, string | number>,
): CommandResult<T> {
  return { ok: false, error: { key, params } };
}

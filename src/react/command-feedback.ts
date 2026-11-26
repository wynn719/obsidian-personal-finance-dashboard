/**
 * The single place a use-case result becomes user-visible UI.
 *
 * Use-cases return translation keys (never `Notice`), which keeps them
 * testable outside Obsidian. Forms and table actions funnel through
 * `runCommand` so success/partial/failure feedback stays consistent.
 */

import { Notice } from "obsidian";
import { t } from "../i18n";
import type { CommandMessage, CommandResult } from "../use-cases/result";

/** Show one use-case message. The only `new Notice` for command feedback. */
export function showMessage(message: CommandMessage): void {
  new Notice(t(message.key, message.params));
}

/**
 * Show the result's message (success or failure) and report whether the
 * action succeeded — forms close only on success.
 */
export async function runCommand<T>(
  action: CommandResult<T> | Promise<CommandResult<T>>,
): Promise<boolean> {
  const result = await action;

  if (result.ok) {
    if (result.notice) showMessage(result.notice);
    return true;
  }

  showMessage(result.error);
  return false;
}

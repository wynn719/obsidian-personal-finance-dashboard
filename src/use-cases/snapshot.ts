/** Monthly asset-snapshot write use-case. */

import type { AssetSnapshot, CategoryAmount } from "../domain/models";
import { generateId } from "../shared/ids";
import { fail, ok, type CommandMessage, type CommandResult } from "./result";
import { hasMonth } from "./validation";

export interface SnapshotPort {
  addOrUpdateSnapshot(snapshot: AssetSnapshot): Promise<void>;
}

/** One category row as typed into the form — amounts stay raw strings. */
export interface SnapshotCategoryInput {
  category: string;
  amount: string;
  details: string;
}

export interface SaveSnapshotInput {
  existing?: AssetSnapshot;
  month: string;
  note: string;
  categories: readonly SnapshotCategoryInput[];
}

/**
 * Field validation, exported separately so the form can run it *before* its
 * "overwrite this month?" confirmation — the same order the old inline
 * checks used.
 */
export function validateSnapshotInput(
  input: SaveSnapshotInput,
): CommandMessage | null {
  if (!hasMonth(input.month)) return { key: "modal.snapshot.invalidMonth" };

  for (const row of input.categories) {
    if (!row.amount) continue;
    const amount = parseFloat(row.amount);
    if (isNaN(amount) || amount < 0) {
      return { key: "modal.snapshot.invalidAmount", params: { category: row.category } };
    }
  }
  return null;
}

export async function saveSnapshot(
  store: SnapshotPort,
  input: SaveSnapshotInput,
): Promise<CommandResult<AssetSnapshot>> {
  const invalid = validateSnapshotInput(input);
  if (invalid) return { ok: false, error: invalid };

  const categories: CategoryAmount[] = [];
  let totalAssets = 0;
  for (const row of input.categories) {
    const amount = row.amount ? parseFloat(row.amount) : 0;
    categories.push({
      category: row.category,
      amount,
      details: row.details || undefined,
    });
    totalAssets += amount;
  }

  const snapshot: AssetSnapshot = {
    id: input.existing?.id ?? generateId(),
    month: input.month,
    categories,
    totalAssets,
    note: input.note || undefined,
  };

  try {
    await store.addOrUpdateSnapshot(snapshot);
  } catch (error) {
    console.error("saveSnapshot failed", error);
    return fail("modal.common.saveFailed");
  }

  return ok(snapshot, {
    key: "modal.snapshot.saved",
    params: { month: input.month },
  });
}

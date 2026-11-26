import { useState } from "react";
import { getCurrentMonth } from "../../shared/dates";
import {
  saveSnapshot,
  validateSnapshotInput,
} from "../../use-cases/snapshot";
import { t } from "../../i18n";
import { runCommand, showMessage } from "../command-feedback";
import type { DataStore } from "../../storage/finance-repository";
import type { FinanceSettings, AssetSnapshot } from "../../domain/models";

interface CatData {
  amount: string;
  details: string;
}

export function AssetSnapshotForm({
  store,
  settings,
  existingSnapshot,
  defaultMonth,
  onClose,
}: AssetSnapshotFormProps) {
  const [month, setMonth] = useState(
    existingSnapshot?.month ?? defaultMonth ?? getCurrentMonth(),
  );
  const [note, setNote] = useState(existingSnapshot?.note ?? "");
  const [categoryAmounts, setCategoryAmounts] = useState<Record<string, CatData>>(
    () => {
      const init: Record<string, CatData> = {};
      settings.assetCategories.forEach((cat) => {
        const existing = existingSnapshot?.categories.find(
          (c) => c.category === cat,
        );
        init[cat] = {
          amount: existing ? String(existing.amount) : "",
          details: existing?.details ?? "",
        };
      });
      return init;
    },
  );

  const updateCat = (cat: string, field: keyof CatData, value: string) => {
    setCategoryAmounts((prev) => ({
      ...prev,
      [cat]: { ...prev[cat], [field]: value },
    }));
  };

  const handleSubmit = async () => {
    const input = {
      existing: existingSnapshot,
      month,
      note,
      categories: settings.assetCategories.map((cat) => ({
        category: cat,
        amount: categoryAmounts[cat].amount,
        details: categoryAmounts[cat].details,
      })),
    };

    // Field errors win over the overwrite prompt — same order as before.
    const invalid = validateSnapshotInput(input);
    if (invalid) {
      showMessage(invalid);
      return;
    }

    // Overwriting an existing month is a UI confirmation, so it stays here.
    if (!existingSnapshot && store.getSnapshotByMonth(month)) {
      if (!confirm(t("modal.snapshot.overwriteConfirm", { month }))) return;
    }

    if (await runCommand(saveSnapshot(store, input))) onClose();
  };

  return (
    <div className="finance-modal-form">
      <h2>
        {existingSnapshot
          ? t("modal.snapshot.titleEdit")
          : t("modal.snapshot.titleAdd")}
      </h2>

      <label className="finance-field">
        <span className="finance-field-label">{t("modal.snapshot.month")}</span>
        <input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
        />
      </label>

      <h3>{t("modal.snapshot.categories")}</h3>
      {settings.assetCategories.map((cat) => {
        const data = categoryAmounts[cat];
        return (
          <div key={cat} className="finance-field-row">
            <span className="finance-field-label">{cat}</span>
            <input
              type="number"
              placeholder={t("modal.cashFlow.amount")}
              value={data.amount}
              onChange={(e) => updateCat(cat, "amount", e.target.value)}
            />
            <input
              type="text"
              placeholder={t("modal.snapshot.detailsPlaceholder")}
              value={data.details}
              onChange={(e) => updateCat(cat, "details", e.target.value)}
            />
          </div>
        );
      })}

      <label className="finance-field">
        <span className="finance-field-label">{t("modal.snapshot.note")}</span>
        <input
          type="text"
          placeholder={t("modal.snapshot.notePlaceholder")}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>

      <button
        className="finance-btn finance-btn-cta"
        onClick={handleSubmit}
      >
        {t("modal.snapshot.save")}
      </button>
    </div>
  );
}

export interface AssetSnapshotFormProps {
  store: DataStore;
  settings: FinanceSettings;
  existingSnapshot?: AssetSnapshot;
  /** Default month for a new snapshot (the selected period's end) */
  defaultMonth?: string;
  onClose: () => void;
}

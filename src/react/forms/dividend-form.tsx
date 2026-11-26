import { useMemo, useState } from "react";
import { getCurrentDate } from "../../shared/dates";
import { saveDividend } from "../../use-cases/dividend";
import { t } from "../../i18n";
import { runCommand } from "../command-feedback";
import type { DataStore } from "../../storage/finance-repository";
import type { DividendRecord } from "../../domain/models";

export function DividendForm({
  store,
  existingRecord,
  defaultDate,
  onClose,
}: DividendFormProps) {
  const [date, setDate] = useState(
    existingRecord?.date ?? defaultDate ?? getCurrentDate(),
  );
  const [stockName, setStockName] = useState(existingRecord?.stockName ?? "");
  const [amount, setAmount] = useState(
    existingRecord ? String(existingRecord.amount) : "",
  );
  const [note, setNote] = useState(existingRecord?.note ?? "");

  const existingNames = useMemo(() => {
    const names = new Set<string>();
    store.getAllDividendRecords().forEach((r) => names.add(r.stockName));
    return Array.from(names);
  }, [store]);

  const handleSubmit = async () => {
    const saved = await runCommand(
      saveDividend(store, {
        existing: existingRecord,
        date,
        stockName,
        amount,
        note,
      }),
    );
    if (saved) onClose();
  };

  return (
    <div className="finance-modal-form">
      <h2>
        {existingRecord
          ? t("modal.dividend.titleEdit")
          : t("modal.dividend.titleAdd")}
      </h2>

      <label className="finance-field">
        <span className="finance-field-label">{t("modal.dividend.date")}</span>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
      </label>

      <label className="finance-field">
        <span className="finance-field-label">{t("modal.dividend.stockName")}</span>
        <input
          type="text"
          list="finance-stock-names"
          placeholder={t("modal.dividend.stockNamePlaceholder")}
          value={stockName}
          onChange={(e) => setStockName(e.target.value)}
        />
      </label>
      <datalist id="finance-stock-names">
        {existingNames.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>

      <label className="finance-field">
        <span className="finance-field-label">{t("modal.dividend.amount")}</span>
        <input
          type="number"
          min="0"
          placeholder={t("modal.dividend.amountPlaceholder")}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </label>

      <label className="finance-field">
        <span className="finance-field-label">{t("modal.dividend.note")}</span>
        <input
          type="text"
          placeholder={t("modal.dividend.notePlaceholder")}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>

      <button className="finance-btn finance-btn-cta" onClick={handleSubmit}>
        {t("modal.dividend.save")}
      </button>
    </div>
  );
}

export interface DividendFormProps {
  store: DataStore;
  existingRecord?: DividendRecord;
  /** Default date for a new record (the selected period's end) */
  defaultDate?: string;
  onClose: () => void;
}

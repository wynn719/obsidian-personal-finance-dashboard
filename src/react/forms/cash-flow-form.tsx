import { useState } from "react";
import type { CashFlowType, CashFlowRecord, FinanceSettings } from "../../domain/models";
import { getCurrentDate } from "../../shared/dates";
import { saveCashFlow } from "../../use-cases/cash-flow";
import { t } from "../../i18n";
import { runCommand } from "../command-feedback";
import type { DataStore } from "../../storage/finance-repository";

export function CashFlowForm({
  store,
  settings,
  defaultType,
  existingRecord,
  defaultDate,
  onClose,
}: CashFlowFormProps) {
  const [type, setType] = useState<CashFlowType>(
    existingRecord?.type ?? defaultType,
  );
  const [date, setDate] = useState(
    existingRecord?.date ?? defaultDate ?? getCurrentDate(),
  );
  const [amount, setAmount] = useState(
    existingRecord ? String(existingRecord.amount) : "",
  );
  const [category, setCategory] = useState(existingRecord?.category ?? "");
  const [note, setNote] = useState(existingRecord?.note ?? "");

  const categories =
    type === "income" ? settings.incomeCategories : settings.expenseCategories;

  const handleTypeChange = (value: CashFlowType) => {
    setType(value);
    setCategory("");
  };

  const handleSubmit = async () => {
    const saved = await runCommand(
      saveCashFlow(store, {
        existing: existingRecord,
        type,
        date,
        amount,
        category,
        note,
      }),
    );
    if (saved) onClose();
  };

  return (
    <div className="finance-modal-form">
      <h2>
        {existingRecord
          ? t("modal.cashFlow.titleEdit")
          : t("modal.cashFlow.titleAdd")}
      </h2>

      <label className="finance-field">
        <span className="finance-field-label">{t("modal.cashFlow.type")}</span>
        <select
          value={type}
          onChange={(e) => handleTypeChange(e.target.value as CashFlowType)}
        >
          <option value="income">{t("modal.cashFlow.typeIncome")}</option>
          <option value="expense">{t("modal.cashFlow.typeExpense")}</option>
        </select>
      </label>

      <label className="finance-field">
        <span className="finance-field-label">{t("modal.cashFlow.date")}</span>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
      </label>

      <label className="finance-field">
        <span className="finance-field-label">{t("modal.cashFlow.amount")}</span>
        <input
          type="number"
          min="0"
          placeholder={t("modal.cashFlow.amountPlaceholder")}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </label>

      <label className="finance-field">
        <span className="finance-field-label">{t("modal.cashFlow.category")}</span>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">{t("modal.cashFlow.categorySelect")}</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </label>

      <label className="finance-field">
        <span className="finance-field-label">{t("modal.cashFlow.note")}</span>
        <input
          type="text"
          placeholder={t("modal.cashFlow.notePlaceholder")}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>

      <button className="finance-btn finance-btn-cta" onClick={handleSubmit}>
        {t("modal.cashFlow.save")}
      </button>
    </div>
  );
}

export interface CashFlowFormProps {
  store: DataStore;
  settings: FinanceSettings;
  defaultType: CashFlowRecord["type"];
  existingRecord?: CashFlowRecord;
  /** Default date for a new record (the selected period's end) */
  defaultDate?: string;
  onClose: () => void;
}

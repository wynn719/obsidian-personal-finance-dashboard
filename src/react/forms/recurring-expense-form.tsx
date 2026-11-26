import { useState } from "react";
import type { RecurringFrequency, FinanceSettings, RecurringExpense } from "../../domain/models";
import { getCurrentDate } from "../../shared/dates";
import { saveRecurringExpense } from "../../use-cases/recurring-expense";
import { t } from "../../i18n";
import { runCommand } from "../command-feedback";
import type { DataStore } from "../../storage/finance-repository";

/**
 * 新增/编辑经常性支出规则（订阅、自动扣款、房租…）。
 *
 * 规则只存一次（Misc.md），运行时按频率展开成每次扣款，因此这里只需要
 * 首次扣款日和可选的结束日，不需要逐月录入。
 */
export function RecurringExpenseForm({
  store,
  settings,
  existingRule,
  onClose,
}: RecurringExpenseFormProps) {
  const [name, setName] = useState(existingRule?.name ?? "");
  const [amount, setAmount] = useState(
    existingRule ? String(existingRule.amount) : "",
  );
  const [category, setCategory] = useState(existingRule?.category ?? "");
  const [frequency, setFrequency] = useState<RecurringFrequency>(
    existingRule?.frequency ?? "monthly",
  );
  const [startDate, setStartDate] = useState(
    existingRule?.startDate ?? getCurrentDate(),
  );
  const [endDate, setEndDate] = useState(existingRule?.endDate ?? "");
  const [note, setNote] = useState(existingRule?.note ?? "");

  // 编辑旧规则时分类可能已被设置页移除，补回选项避免静默清空
  const categories = category
    ? Array.from(new Set([category, ...settings.expenseCategories]))
    : settings.expenseCategories;

  const handleSubmit = async () => {
    const saved = await runCommand(
      saveRecurringExpense(store, {
        existing: existingRule,
        name,
        amount,
        category,
        frequency,
        startDate,
        endDate,
        note,
      }),
    );
    if (saved) onClose();
  };

  return (
    <div className="finance-modal-form">
      <h2>
        {existingRule
          ? t("modal.recurring.titleEdit")
          : t("modal.recurring.titleAdd")}
      </h2>

      <label className="finance-field">
        <span className="finance-field-label">
          {t("modal.recurring.name")}
        </span>
        <input
          type="text"
          placeholder={t("modal.recurring.namePlaceholder")}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>

      <label className="finance-field">
        <span className="finance-field-label">
          {t("modal.recurring.amount")}
        </span>
        <input
          type="number"
          min="0"
          step="0.01"
          placeholder={t("modal.recurring.amountPlaceholder")}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </label>

      <label className="finance-field">
        <span className="finance-field-label">
          {t("modal.recurring.category")}
        </span>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">{t("modal.recurring.categorySelect")}</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </label>

      <label className="finance-field">
        <span className="finance-field-label">
          {t("modal.recurring.frequency")}
        </span>
        <select
          value={frequency}
          onChange={(e) =>
            setFrequency(e.target.value as RecurringFrequency)
          }
        >
          <option value="monthly">
            {t("modal.recurring.frequencyMonthly")}
          </option>
          <option value="weekly">
            {t("modal.recurring.frequencyWeekly")}
          </option>
        </select>
      </label>

      <label className="finance-field">
        <span className="finance-field-label">
          {t("modal.recurring.startDate")}
        </span>
        <input
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
        />
        <span className="finance-field-hint">
          {t("modal.recurring.startDateHint")}
        </span>
      </label>

      <label className="finance-field">
        <span className="finance-field-label">
          {t("modal.recurring.endDate")}
        </span>
        <input
          type="date"
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
        />
        <span className="finance-field-hint">
          {t("modal.recurring.endDateHint")}
        </span>
      </label>

      <label className="finance-field">
        <span className="finance-field-label">
          {t("modal.recurring.note")}
        </span>
        <input
          type="text"
          placeholder={t("modal.recurring.notePlaceholder")}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>

      <button className="finance-btn finance-btn-cta" onClick={handleSubmit}>
        {t("modal.recurring.save")}
      </button>
    </div>
  );
}

export interface RecurringExpenseFormProps {
  store: DataStore;
  settings: FinanceSettings;
  existingRule?: RecurringExpense;
  onClose: () => void;
}

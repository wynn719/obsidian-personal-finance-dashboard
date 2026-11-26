import { useState } from "react";
import type { HoldingCurrency, StockHolding } from "../../domain/models";
import { fetchQuoteName } from "../../services/quote-service";
import { saveHolding } from "../../use-cases/holding";
import { t } from "../../i18n";
import { runCommand } from "../command-feedback";
import type { DataStore } from "../../storage/finance-repository";

/**
 * 添加/编辑持仓：股票代码 + 持股数必填，摊薄成本选填。
 * 股票名称由行情接口写入（只读展示），代码失焦时自动拉取；
 * 查不到名称则无法保存。市值在「刷新行情」时按 股数 × 现价 写回；
 * 摊薄成本允许为负或 0（成本已收回），刷新行情不会覆盖。
 */
export function HoldingForm({
  store,
  existingHolding,
  onClose,
}: HoldingFormProps) {
  const [symbol, setSymbol] = useState(existingHolding?.symbol ?? "");
  const [shares, setShares] = useState(
    existingHolding?.shares ? String(existingHolding.shares) : "",
  );
  const [costPrice, setCostPrice] = useState(
    existingHolding?.costPrice !== undefined
      ? String(existingHolding.costPrice)
      : "",
  );
  // Existing holding: show persisted name; new entry: filled after lookup
  const [name, setName] = useState(existingHolding?.name ?? "");
  const [currency, setCurrency] = useState<HoldingCurrency | null>(
    existingHolding?.currency ?? null,
  );
  const [checking, setChecking] = useState(false);
  const [lookedUp, setLookedUp] = useState(Boolean(existingHolding?.name));

  const handleSymbolLookup = async () => {
    const code = symbol.trim();
    if (!code || checking) return;
    setChecking(true);
    try {
      const fetched = await fetchQuoteName(code);
      if (fetched) {
        setName(fetched.name);
        setCurrency(fetched.currency);
        setLookedUp(true);
      } else {
        setName("");
        setCurrency(null);
        setLookedUp(false);
      }
    } finally {
      setChecking(false);
    }
  };

  const handleSubmit = async () => {
    const saved = await runCommand(
      saveHolding(store, {
        existing: existingHolding,
        symbol,
        shares,
        costPrice,
        name,
        currency,
      }),
    );
    if (saved) onClose();
  };

  return (
    <div className="finance-modal-form">
      <h2>
        {existingHolding
          ? t("modal.holding.titleEdit")
          : t("modal.holding.titleAdd")}
      </h2>

      <label className="finance-field">
        <span className="finance-field-label">
          {t("modal.holding.symbol")}
        </span>
        <input
          type="text"
          placeholder={t("modal.holding.symbolPlaceholder")}
          value={symbol}
          onChange={(e) => {
            const next = e.target.value;
            setSymbol(next);
            // Symbol changed → previous lookup result is stale
            setLookedUp(Boolean(existingHolding?.name));
            // 旧摊薄成本属于旧标的，代码一变就清空，避免误存
            if (
              existingHolding &&
              next.trim().toUpperCase() !== existingHolding.symbol.toUpperCase()
            ) {
              setCostPrice("");
            }
          }}
          onBlur={handleSymbolLookup}
        />
        <span className="finance-field-hint">
          {checking
            ? t("modal.holding.checking")
            : t("modal.holding.symbolHint")}
        </span>
      </label>

      <label className="finance-field">
        <span className="finance-field-label">{t("modal.holding.name")}</span>
        <div className="finance-name-currency-row">
          <input
            type="text"
            className="finance-input-readonly"
            placeholder={checking ? t("modal.holding.checking") : ""}
            value={name}
            readOnly
          />
          {currency ? (
            <span className="finance-holding-symbol" title={t("modal.holding.currency")}>
              {currency}
            </span>
          ) : null}
        </div>
        {lookedUp ? null : (
          <span className="finance-field-hint">
            {t("modal.holding.nameAutoHint")}
          </span>
        )}
      </label>

      <label className="finance-field">
        <span className="finance-field-label">
          {t("modal.holding.shares")}
        </span>
        <input
          type="number"
          min="0"
          step="any"
          placeholder={t("modal.holding.sharesPlaceholder")}
          value={shares}
          onChange={(e) => setShares(e.target.value)}
        />
      </label>

      <label className="finance-field">
        <span className="finance-field-label">
          {t("modal.holding.costPrice")}
        </span>
        <input
          type="number"
          step="any"
          placeholder={t("modal.holding.costPricePlaceholder")}
          value={costPrice}
          onChange={(e) => setCostPrice(e.target.value)}
        />
        <span className="finance-field-hint">
          {t("modal.holding.costPriceHint")}
        </span>
      </label>

      <button className="finance-btn finance-btn-cta" onClick={handleSubmit}>
        {t("modal.holding.save")}
      </button>
    </div>
  );
}

export interface HoldingFormProps {
  store: DataStore;
  existingHolding?: StockHolding;
  onClose: () => void;
}

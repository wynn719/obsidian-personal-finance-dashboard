import { useState } from "react";
import { useFinanceData } from "../hooks/use-finance-data";
import { Icon } from "../infra/icon";
import { HoldingsTable } from "./holdings-table";
import { useQuoteRefresh } from "../hooks/use-quote-refresh";
import { deleteHolding } from "../../use-cases/holding";
import { runCommand } from "../command-feedback";
import { t } from "../../i18n";
import type { DataStore } from "../../storage/finance-repository";
import type { FinanceCalculator } from "../../domain/calculator";
import type { StockHolding } from "../../domain/models";

/** 最近一次成功刷新时间（跨弹窗/仪表盘展示用） */
function formatQuoteTime(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(
    d.getMinutes(),
  ).padStart(2, "0")}`;
}

/**
 * 股票持仓管理视图（弹窗内）：
 * useFinanceData 订阅 store，弹窗内增删改/行情刷新后实时更新；
 * 市值与占比统一按人民币口径换算（背后完成，无需手动切换）；
 * 单条添加/编辑通过回调再压入一层持仓表单页。
 */
export function HoldingsManage({
  store,
  calculator,
  onAddHolding,
  onEditHolding,
}: HoldingsManageProps) {
  useFinanceData(store);
  const [maskNumbers, setMaskNumbers] = useState(false);
  const { refreshing, refreshQuotes } = useQuoteRefresh(store);

  const view = calculator.getHoldingsView("CNY");
  const lastQuoteTime = view.rows
    .map((row) => row.holding)
    .map((h) => h.quoteTime)
    .filter(Boolean)
    .sort()
    .pop();

  const handleDelete = async (id: string) => {
    await runCommand(deleteHolding(store, id));
  };

  return (
    <div className="finance-modal-holdings">
      <div className="finance-modal-holdings-header">
        <h2>{t("modal.holdingsManage.title")}</h2>
        <div className="finance-actions">
          {lastQuoteTime ? (
            <span className="finance-quote-time">
              {t("holdings.quoteUpdatedAt", {
                time: formatQuoteTime(lastQuoteTime),
              })}
            </span>
          ) : null}
          <button
            className={`finance-btn${refreshing ? " finance-btn-active" : ""}`}
            onClick={refreshQuotes}
            disabled={refreshing}
            title={t("holdings.btn.refreshQuotes")}
          >
            <Icon name="refresh-cw" />
          </button>
          <button
            className={`finance-btn${maskNumbers ? " finance-btn-active" : ""}`}
            onClick={() => setMaskNumbers((m) => !m)}
          >
            <Icon name={maskNumbers ? "eye-off" : "eye"} />
          </button>
          <button className="finance-btn finance-btn-cta" onClick={onAddHolding}>
            <Icon name="plus" />
            <span className="finance-btn-label">
              {t("holdings.btn.addHolding")}
            </span>
          </button>
        </div>
      </div>

      <HoldingsTable
        view={view}
        maskNumbers={maskNumbers}
        onEdit={onEditHolding}
        onDelete={handleDelete}
        bare
      />
    </div>
  );
}

export interface HoldingsManageProps {
  store: DataStore;
  calculator: FinanceCalculator;
  onAddHolding: () => void;
  onEditHolding: (holding: StockHolding) => void;
}

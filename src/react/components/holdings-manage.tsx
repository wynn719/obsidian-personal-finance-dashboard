import { useFinanceData } from "../hooks/use-finance-data";
import { HoldingsTable } from "./holdings-table";
import { deleteHolding } from "../../use-cases/holding";
import { runCommand } from "../command-feedback";
import { Icon } from "../infra/icon";
import { formatClockTime } from "../../shared/format";
import { t } from "../../i18n";
import type { DataStore } from "../../storage/finance-repository";
import type { FinanceCalculator } from "../../domain/calculator";
import type { StockHolding } from "../../domain/models";

/**
 * 股票持仓占比明细（二级页内容）。
 *
 * 标题、返回与操作栏都由外层 FormPage 提供；这里只负责表格本身。
 * `useFinanceData` 订阅 store，增删改 / 行情刷新后实时更新。
 */
export function HoldingsManage({
  store,
  calculator,
  onEditHolding,
}: HoldingsManageProps) {
  useFinanceData(store);
  const view = calculator.getHoldingsView("CNY");

  const handleDelete = async (id: string) => {
    await runCommand(deleteHolding(store, id));
  };

  return (
    <div className="finance-modal-holdings">
      <HoldingsTable
        view={view}
        maskNumbers={false}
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
  onEditHolding: (holding: StockHolding) => void;
}

export interface HoldingsManageActionsProps {
  /** Latest successful quote refresh, ISO timestamp */
  lastQuoteTime?: string;
  refreshing: boolean;
  onRefresh: () => void;
  onAddHolding: () => void;
}

/**
 * 持仓明细页的标题右侧操作：更新时间 + 刷新行情 + 添加持仓。
 * 由 FinanceApp 塞进 FormPage 的 `actions` 槽，和「返回 - 标题」同一行。
 */
export function HoldingsManageActions({
  lastQuoteTime,
  refreshing,
  onRefresh,
  onAddHolding,
}: HoldingsManageActionsProps) {
  return (
    <>
      {lastQuoteTime ? (
        <span className="finance-quote-time">
          {t("holdings.quoteUpdatedAt", {
            time: formatClockTime(lastQuoteTime),
          })}
        </span>
      ) : null}
      <button
        className={`finance-btn${refreshing ? " finance-btn-active" : ""}`}
        onClick={onRefresh}
        disabled={refreshing}
        title={t("holdings.btn.refreshQuotes")}
      >
        <Icon name="refresh-cw" />
      </button>
      <button className="finance-btn finance-btn-cta" onClick={onAddHolding}>
        <Icon name="plus" />
        <span className="finance-btn-label">
          {t("holdings.btn.addHolding")}
        </span>
      </button>
    </>
  );
}

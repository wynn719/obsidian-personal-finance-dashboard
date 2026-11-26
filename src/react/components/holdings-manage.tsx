import { useFinanceData } from "../hooks/use-finance-data";
import { HoldingsTable } from "./holdings-table";
import { deleteHolding } from "../../use-cases/holding";
import { runCommand } from "../command-feedback";
import { t } from "../../i18n";
import { PageAction } from "./common/page-actions";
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
  refreshing: boolean;
  onRefresh: () => void;
  onAddHolding: () => void;
}

/**
 * 持仓明细页的标题右侧操作：刷新行情 + 添加持仓。
 * 由 FinanceApp 塞进 FormPage 的 `actions` 槽，和「返回 - 标题 - 更新时间」
 * 同一行；「更新于」不再混在按钮里，走 FormPage 的 `meta` 槽。
 */
export function HoldingsManageActions({
  refreshing,
  onRefresh,
  onAddHolding,
}: HoldingsManageActionsProps) {
  return (
    <>
      <PageAction
        icon="refresh-cw"
        label={t("holdings.btn.refreshQuotes")}
        onClick={onRefresh}
        disabled={refreshing}
        spinning={refreshing}
      />
      <PageAction
        variant="primary"
        icon="plus"
        label={t("holdings.btn.addHolding")}
        onClick={onAddHolding}
      />
    </>
  );
}

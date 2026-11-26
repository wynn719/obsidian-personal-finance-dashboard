import type { ReactNode } from "react";
import type { DataStore } from "../../storage/finance-repository";
import type { FinanceCalculator } from "../../domain/calculator";
import type { AccumulationStore } from "../../accumulation/store";
import type {
  AccumulationPlan,
  AccumulationTrade,
} from "../../accumulation/types";
import type {
  AssetSnapshot,
  CashFlowRecord,
  CashFlowType,
  DividendRecord,
  FinanceSettings,
  RecurringExpense,
  StockHolding,
} from "../../domain/models";
import { t } from "../../i18n";
import { HoldingsManage } from "../components/holdings-manage";
import { AccumulationPlanForm } from "./accumulation-plan-form";
import { AccumulationTradeForm } from "./accumulation-trade-form";
import { AssetSnapshotForm } from "./asset-snapshot-form";
import { CashFlowForm } from "./cash-flow-form";
import { DividendForm } from "./dividend-form";
import { HoldingForm } from "./holding-form";
import { RecurringExpenseForm } from "./recurring-expense-form";

/**
 * 所有「增删改」表单的统一描述。
 *
 * 由 FinanceApp 压入视图栈，整页展示（见 form-page.tsx）。命令面板等
 * 仪表盘外入口也通过 ItemView 注入的 handler 走同一个栈，全端只有一套
 * 表单呈现，不再区分 Modal / 二级页。
 */
export type FinanceFormSpec =
  | { kind: "snapshot"; snapshot?: AssetSnapshot; defaultMonth?: string }
  | {
      kind: "cashflow";
      record?: CashFlowRecord;
      defaultType?: CashFlowType;
      defaultDate?: string;
    }
  | { kind: "dividend"; record?: DividendRecord; defaultDate?: string }
  | { kind: "recurring"; rule?: RecurringExpense }
  | { kind: "holding"; holding?: StockHolding }
  | { kind: "holdings" }
  | { kind: "accumulation-plan"; plan?: AccumulationPlan }
  | {
      kind: "accumulation-trade";
      planId: string;
      trade?: AccumulationTrade;
      defaultStageOrder?: number | null;
    };

export interface FinanceFormDeps {
  store: DataStore;
  calculator: FinanceCalculator;
  settings: FinanceSettings;
  accumulationStore: AccumulationStore;
  /** 再开一层表单：压入同一个二级页栈（如持仓管理 → 单条持仓）。 */
  openForm: (spec: FinanceFormSpec) => void;
}

/** 二级页工具条标题。 */
export function financeFormTitle(spec: FinanceFormSpec): string {
  switch (spec.kind) {
    case "snapshot":
      return spec.snapshot
        ? t("modal.snapshot.titleEdit")
        : t("modal.snapshot.titleAdd");
    case "cashflow":
      return spec.record
        ? t("modal.cashFlow.titleEdit")
        : t("modal.cashFlow.titleAdd");
    case "dividend":
      return spec.record
        ? t("modal.dividend.titleEdit")
        : t("modal.dividend.titleAdd");
    case "recurring":
      return spec.rule
        ? t("modal.recurring.titleEdit")
        : t("modal.recurring.titleAdd");
    case "holding":
      return spec.holding
        ? t("modal.holding.titleEdit")
        : t("modal.holding.titleAdd");
    case "holdings":
      return t("modal.holdingsManage.title");
    case "accumulation-plan":
      return spec.plan ? t("acc.form.titleEdit") : t("acc.form.titleCreate");
    case "accumulation-trade":
      return spec.trade ? t("acc.trade.titleEdit") : t("acc.trade.titleCreate");
  }
}

/** 把 spec 渲染成具体表单；onClose 在保存成功 / 取消 / 返回时调用。 */
export function renderFinanceForm(
  spec: FinanceFormSpec,
  deps: FinanceFormDeps,
  onClose: () => void,
): ReactNode {
  const { store, calculator, settings, accumulationStore } = deps;

  switch (spec.kind) {
    case "snapshot":
      return (
        <AssetSnapshotForm
          store={store}
          settings={settings}
          existingSnapshot={spec.snapshot}
          defaultMonth={spec.defaultMonth}
          onClose={onClose}
        />
      );
    case "cashflow":
      return (
        <CashFlowForm
          store={store}
          settings={settings}
          defaultType={spec.defaultType ?? "income"}
          existingRecord={spec.record}
          defaultDate={spec.defaultDate}
          onClose={onClose}
        />
      );
    case "dividend":
      return (
        <DividendForm
          store={store}
          existingRecord={spec.record}
          defaultDate={spec.defaultDate}
          onClose={onClose}
        />
      );
    case "recurring":
      return (
        <RecurringExpenseForm
          store={store}
          settings={settings}
          existingRule={spec.rule}
          onClose={onClose}
        />
      );
    case "holding":
      return (
        <HoldingForm
          store={store}
          existingHolding={spec.holding}
          onClose={onClose}
        />
      );
    case "holdings":
      return (
        <HoldingsManage
          store={store}
          calculator={calculator}
          onEditHolding={(holding) =>
            deps.openForm({ kind: "holding", holding })
          }
        />
      );
    case "accumulation-plan":
      return (
        <AccumulationPlanForm
          store={accumulationStore}
          existingPlan={spec.plan}
          premiums={store.getEtfPremiums()}
          onClose={onClose}
        />
      );
    case "accumulation-trade":
      return (
        <AccumulationTradeForm
          store={accumulationStore}
          planId={spec.planId}
          defaultStageOrder={spec.defaultStageOrder}
          existingTrade={spec.trade}
          premiums={store.getEtfPremiums()}
          onClose={onClose}
        />
      );
  }
}

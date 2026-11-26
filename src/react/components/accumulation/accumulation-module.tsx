import {
  filterPlanRows,
  resolveFxRate,
  sortPlanRows,
  toListRow,
} from "../../../accumulation/calc";
import type { FxHolding } from "../../../accumulation/calc";
import type {
  AccCurrency,
  AccumulationPlan,
  AccumulationTrade,
  PlanListFilter,
  PlanSortKey,
} from "../../../accumulation/types";
import type { AccumulationStore } from "../../../accumulation/store";
import type { EtfPremiumRow } from "../../../domain/models";
import { t } from "../../../i18n";
import { Icon } from "../../infra/icon";
import { useAccumulationData } from "../../hooks/use-accumulation-data";
import { FormPage } from "../../forms/form-page";
import { AccumulationDetail } from "./accumulation-detail";
import { AccumulationList } from "./accumulation-list";

/** 建仓的两个页面；由 FinanceApp 的二级页栈统一持有与弹栈。 */
export type AccScreen = { kind: "list" } | { kind: "detail"; planId: string };

interface AccumulationModuleProps {
  store: AccumulationStore;
  screen: AccScreen;
  maskNumbers: boolean;
  /** 缓存的 ETF 溢价：详情页据此提示 QDII 溢价风险 */
  premiums: EtfPremiumRow[];
  holdings: FxHolding[];
  fxReferenceRates: Partial<Record<AccCurrency, number>>;
  /** 列表筛选 / 排序：状态由 FinanceApp 持有，进出详情不丢 */
  filter: PlanListFilter;
  sortKey: PlanSortKey;
  onFilterChange: (filter: PlanListFilter) => void;
  onSortChange: (sortKey: PlanSortKey) => void;
  onOpenPlan: (planId: string) => void;
  onBack: () => void;
  onEditPlan: (plan: AccumulationPlan) => void;
  onOpenTrade: (planId: string, trade?: AccumulationTrade) => void;
  onCreate: () => void;
}

/**
 * 建仓视图容器：列表 / 详情。
 *
 * 外壳（返回工具条、页面宽度、滚动位置）与表单二级页共用 FormPage，
 * 由 FinanceApp 的同一个栈驱动；这里只把当前 screen 映射到具体页面。
 */
export function AccumulationModule({
  store,
  screen,
  maskNumbers,
  premiums,
  holdings,
  fxReferenceRates,
  filter,
  sortKey,
  onFilterChange,
  onSortChange,
  onOpenPlan,
  onBack,
  onEditPlan,
  onOpenTrade,
  onCreate,
}: AccumulationModuleProps) {
  const { plans, brokenPlans } = useAccumulationData(store);

  const rows = sortPlanRows(
    filterPlanRows(
      plans.map((plan) =>
        toListRow(plan, resolveFxRate(plan, holdings, fxReferenceRates)),
      ),
      filter,
    ),
    sortKey,
    sortKey === "updatedAt" ? "desc" : "asc",
  );

  if (screen.kind === "detail") {
    const plan = store.getPlan(screen.planId);
    if (!plan) {
      return (
        <div className="finance-acc-module">
          <FormPage bare title={t("acc.list.title")} onBack={onBack}>
            <p className="finance-empty">{t("acc.list.empty")}</p>
          </FormPage>
        </div>
      );
    }
    return (
      <div className="finance-acc-module">
        <AccumulationDetail
          store={store}
          plan={plan}
          maskNumbers={maskNumbers}
          premiums={premiums}
          onEditPlan={onEditPlan}
          onOpenTrade={onOpenTrade}
          onBack={onBack}
        />
      </div>
    );
  }

  return (
    <div className="finance-acc-module">
      <AccumulationList
        rows={rows}
        filter={filter}
        sortKey={sortKey}
        maskNumbers={maskNumbers}
        onFilterChange={(patch) => onFilterChange({ ...filter, ...patch })}
        onSortChange={onSortChange}
        onOpenPlan={onOpenPlan}
        onCreate={onCreate}
        onBack={onBack}
      />

      {brokenPlans.length > 0 ? (
        <div className="finance-acc-warning finance-acc-broken-list">
          <span>
            <Icon name="alert-triangle" /> {t("acc.warning.broken")}
          </span>
          <ul>
            {brokenPlans.map((item) => (
              <li key={item.path}>
                <button
                  className="finance-btn-small"
                  onClick={() => void store.openPath(item.path)}
                  title={t("acc.action.openFile")}
                >
                  {item.path}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

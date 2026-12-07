import { formatCents, formatPrice } from "../../../accumulation/money";
import {
  resolveFxRate,
  sumPlanBudgetsInCny,
  toListRow,
} from "../../../accumulation/calc";
import type { AccCurrency, PlanListRow } from "../../../accumulation/types";
import { t } from "../../../i18n";
import { CardChip, CardHeader, CardIconButton } from "../common/card-header";
import { useAccumulationData } from "../../hooks/use-accumulation-data";
import type { AccumulationStore } from "../../../accumulation/store";
import type { FxHolding } from "../../../accumulation/calc";
import { AccProgress } from "./accumulation-progress";

interface AccumulationCardProps {
  store: AccumulationStore;
  maskNumbers: boolean;
  holdings: FxHolding[];
  fxReferenceRates: Partial<Record<AccCurrency, number>>;
  onOpenAll: () => void;
  onOpenPlan: (id: string) => void;
  onCreate: () => void;
}

/** 进度最低的最靠前；完成了的排最后 */
function urgency(row: PlanListRow): number {
  if (!row.next) return Number.POSITIVE_INFINITY;
  return row.progressPct;
}

/** 工作台里的紧凑卡片：合计预算 + 最近 3 条 + 新建/全部 */
export function AccumulationCard({
  store,
  maskNumbers,
  holdings,
  fxReferenceRates,
  onOpenAll,
  onOpenPlan,
  onCreate,
}: AccumulationCardProps) {
  const { plans } = useAccumulationData(store);
  const mask = (text: string) => (maskNumbers ? "***" : text);

  // 卡片是「正在跑的计划」的视角：已归档的只留在列表/复盘里
  const rows = plans
    .filter((plan) => !plan.archivedAt)
    .map((plan) => toListRow(plan, resolveFxRate(plan, holdings, fxReferenceRates)));
  const totalBudget = sumPlanBudgetsInCny(rows);
  const weightedProgress =
    totalBudget > 0
      ? rows.reduce((sum, row) => sum + row.progressPct * row.budgetDisplayCents, 0) / totalBudget
      : 0;
  const top = [...rows].sort((a, b) => urgency(a) - urgency(b)).slice(0, 3);

  return (
    <div className="finance-section finance-acc-card">
      <CardHeader
        icon="layers"
        title={t("acc.title")}
        chips={<CardChip>{rows.length}</CardChip>}
        actions={
          <>
            <CardIconButton
              icon="plus"
              label={t("acc.btn.new")}
              onClick={onCreate}
            />
            <CardIconButton
              icon="list"
              label={t("acc.btn.all")}
              onClick={onOpenAll}
            />
          </>
        }
      />

      {rows.length === 0 ? (
        <p className="finance-empty">{t("acc.empty")}</p>
      ) : (
        <>
          <div className="finance-acc-total">
            <span className="finance-acc-total-label">{t("acc.card.budget")}</span>
            <span className="finance-acc-total-value">{mask(formatCents(totalBudget))}</span>
            <AccProgress value={weightedProgress} over={weightedProgress > 100} />
          </div>

          <ul className="finance-acc-compact">
            {top.map((row) => (
              <li key={row.plan.id}>
                <button
                  className="finance-acc-compact-row"
                  onClick={() => onOpenPlan(row.plan.id)}
                >
                  <span className="finance-acc-row-name">
                    {row.plan.name}
                    <span className="finance-holding-symbol">{row.plan.symbol}</span>
                  </span>
                  <AccProgress value={row.progressPct} />
                  <span className="finance-acc-row-sub">
                    {row.next
                      ? t("acc.card.next", { price: mask(formatPrice(row.next.triggerPrice)) })
                      : t("acc.card.done")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/**
 * 分批建仓的计算层：触发价、预算、阶段状态、下一次机会、建仓进度。
 *
 * 所有函数都是纯函数（不碰文件、不碰 i18n），可直接在 node --test 里跑。
 * 金额一律整数分；比例用「分 ÷ 分」，不让浮点中间值进持久化。
 */

import { clampPct, convertCents, pct } from "./money";
import type {
  AccumulationPlan,
  AccumulationStage,
  AccCurrency,
  BudgetCheck,
  NextAction,
  PlanListFilter,
  PlanListRow,
  PlanSortKey,
  PlanStatus,
  StageStatus,
  StageView,
} from "./types";

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

// ============================================================
// 触发价
// ============================================================

/**
 * 阶段触发价。
 * drop 模式 = 锚定价 × (1 − 跌幅%)，锚定价在计划创建时锁定，
 * 所以无论之后行情怎么走，触发价都不会漂移；target 模式直接取目标价。
 */
export function computeTriggerPrice(stage: AccumulationStage): number {
  if (stage.triggerMode === "target") {
    if (stage.targetPrice !== undefined && Number.isFinite(stage.targetPrice) && stage.targetPrice > 0) {
      return round4(stage.targetPrice);
    }
    // target 模式但没填目标价：退回跌幅口径，避免触发价变 0 把整条时间线打乱
  }
  const drop = Number.isFinite(stage.dropPct) ? stage.dropPct : 0;
  return round4(stage.anchorPrice * (1 - drop / 100));
}

// ============================================================
// 阶段派生
// ============================================================

/** 状态只看用户标记：确认完成 / 跳过 / 作废，其余都是待执行 */
export function deriveStageStatus(stage: AccumulationStage): StageStatus {
  if (stage.voidedAt) return "voided";
  if (stage.skippedAt) return "skipped";
  if (stage.confirmedAt) return "completed";
  return "pending";
}

export function buildStageViews(plan: AccumulationPlan): StageView[] {
  return [...plan.stages]
    .sort((a, b) => a.order - b.order)
    .map((stage) => ({
      stage,
      triggerPrice: computeTriggerPrice(stage),
      status: deriveStageStatus(stage),
    }));
}

/** 建仓进度：Σ 已完成阶段的计划额 / Σ 应执行的计划额；跳过与作废阶段不计入分母 */
export function planProgressPct(views: StageView[]): number {
  let planned = 0;
  let done = 0;
  for (const view of views) {
    if (view.status === "voided" || view.status === "skipped") continue;
    if (view.stage.plannedCents <= 0) continue;
    planned += view.stage.plannedCents;
    if (view.status === "completed") done += view.stage.plannedCents;
  }
  return clampPct(pct(done, planned));
}

export function derivePlanStatus(plan: AccumulationPlan, views: StageView[]): PlanStatus {
  if (plan.archivedAt) return "archived";
  const meaningful = views.filter((view) => view.status !== "voided");
  if (meaningful.length === 0) return "pending";
  if (meaningful.every((view) => view.status === "completed" || view.status === "skipped")) {
    return "completed";
  }
  if (meaningful.some((view) => view.status === "completed" || view.status === "skipped")) {
    return "active";
  }
  return "pending";
}

// ============================================================
// 预算
// ============================================================

export function budgetCheck(plan: AccumulationPlan): BudgetCheck {
  const totalBudgetCents = plan.totalBudgetCents;
  const reservedCents = Math.round((totalBudgetCents * clampPct(plan.reserveRatio)) / 100);
  const deployableCents = totalBudgetCents - reservedCents;
  const active = plan.stages.filter((stage) => !stage.voidedAt);
  const allocatedCents = active.reduce((sum, stage) => sum + stage.plannedCents, 0);
  const unallocatedCents = deployableCents - allocatedCents;

  return {
    totalBudgetCents,
    reservedCents,
    deployableCents,
    allocatedCents,
    unallocatedCents,
    overAllocated: allocatedCents > deployableCents,
    stageRatios: active.map((stage) => pct(stage.plannedCents, deployableCents)),
  };
}

// ============================================================
// 下一次机会
// ============================================================

const SETTLED: StageStatus[] = ["completed", "skipped", "voided"];

/**
 * 下一次建仓机会。
 * 右侧确认阶段只有在左侧全部了结后才进入候选——它本质是「趋势确认后追加」，
 * 不该在下跌途中抢在补仓前面提示。
 */
export function nextAction(plan: AccumulationPlan, views?: StageView[]): NextAction | null {
  const stageViews = views ?? buildStageViews(plan);
  const leftPending = stageViews.some(
    (view) => view.stage.kind !== "right" && !SETTLED.includes(view.status),
  );

  for (const view of stageViews) {
    if (SETTLED.includes(view.status)) continue;
    if (view.stage.kind === "right" && leftPending) continue;

    return {
      stageOrder: view.stage.order,
      label: view.stage.label,
      triggerPrice: view.triggerPrice,
      plannedCents: view.stage.plannedCents,
      needsManualConfirm: view.stage.kind === "right",
    };
  }
  return null;
}

// ============================================================
// 汇率与列表
// ============================================================

export interface FxHolding {
  symbol: string;
  currency: AccCurrency;
  fxRate: number;
}

/** 汇率优先级：计划覆盖 > 同标的持仓行情 > 设置参考汇率 > 1 */
export function resolveFxRate(
  plan: AccumulationPlan,
  holdings: readonly FxHolding[],
  refRates: Partial<Record<AccCurrency, number>>,
): number {
  if (plan.currency === "CNY") return 1;
  if (plan.fxRateOverride !== undefined && plan.fxRateOverride > 0) return plan.fxRateOverride;

  const holding = holdings.find(
    (item) => item.currency === plan.currency && item.symbol === plan.symbol && item.fxRate > 0,
  );
  if (holding) return holding.fxRate;

  const ref = refRates[plan.currency];
  if (ref !== undefined && ref > 0) return ref;
  return 1;
}

export function toListRow(plan: AccumulationPlan, fxRate: number, broken = false): PlanListRow {
  const views = buildStageViews(plan);
  const budget = budgetCheck(plan);
  return {
    plan,
    status: derivePlanStatus(plan, views),
    progressPct: planProgressPct(views),
    budget,
    budgetDisplayCents: convertCents(budget.totalBudgetCents, plan.currency, "CNY", fxRate),
    next: nextAction(plan, views),
    broken,
  };
}

export function filterPlanRows(rows: PlanListRow[], filter: PlanListFilter): PlanListRow[] {
  return rows.filter((row) => {
    if (filter.market !== "all" && row.plan.market !== filter.market) return false;
    if (filter.assetType !== "all" && row.plan.assetType !== filter.assetType) return false;
    if (filter.status !== "all" && row.status !== filter.status) return false;
    return true;
  });
}

export function sortPlanRows(
  rows: PlanListRow[],
  key: PlanSortKey,
  dir: "asc" | "desc" = "desc",
): PlanListRow[] {
  const sign = dir === "asc" ? 1 : -1;
  const sorted = [...rows].sort((a, b) => {
    switch (key) {
      case "progress":
        return (a.progressPct - b.progressPct) * sign;
      case "updatedAt":
      default:
        return a.plan.updatedAt.localeCompare(b.plan.updatedAt) * sign;
    }
  });
  return sorted;
}

/** 工作台合计：总预算统一折算成人民币后再相加 */
export function sumPlanBudgetsInCny(rows: PlanListRow[]): number {
  return rows.reduce((sum, row) => sum + row.budgetDisplayCents, 0);
}

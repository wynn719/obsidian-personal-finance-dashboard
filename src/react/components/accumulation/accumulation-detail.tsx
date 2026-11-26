import { useState } from "react";
import { Notice } from "obsidian";
import {
  buildCompareRows,
  buildStageViews,
  budgetCheck,
  computeDrawdown,
  computePlanMetrics,
  derivePlanStatus,
  nextAction,
} from "../../../accumulation/calc";
import { formatCents, formatPct, formatPctPlain, formatPrice } from "../../../accumulation/money";
import type {
  AccumulationPlan,
  AccumulationStage,
  AccumulationTrade,
  PlanAdjustment,
} from "../../../accumulation/types";
import type { AccumulationStore } from "../../../accumulation/store";
import type { EtfPremiumRow } from "../../../domain/models";
import { t } from "../../../i18n";
import {
  ETF_PREMIUM_WARN_PCT,
  findEtfPremium,
  isPremiumHigh,
} from "../../../shared/etf-premium";
import { formatPercent } from "../../../shared/format";
import { Icon } from "../../infra/icon";
import { FormPage } from "../../forms/form-page";
import { CardChip, CardHeader, CardIconButton } from "../common/card-header";
import { DataTable, type Column } from "../common/data-table";
import { PageAction } from "../common/page-actions";
import { AccBadge } from "./accumulation-badge";
import { AccumulationCompare } from "./accumulation-compare";
import { AccumulationPriceInline } from "./accumulation-price-inline";
import { AccProgress } from "./accumulation-progress";
import { StageTimeline } from "./accumulation-stage-timeline";
import { AccumulationTrades } from "./accumulation-trades";
import { marketLabel, assetTypeLabel } from "./labels";

interface AccumulationDetailProps {
  store: AccumulationStore;
  plan: AccumulationPlan;
  maskNumbers: boolean;
  /** 缓存的场内 ETF 溢价（Misc.md）；没有拉到过就是空数组 */
  premiums: EtfPremiumRow[];
  onEditPlan: (plan: AccumulationPlan) => void;
  onOpenTrade: (planId: string, trade?: AccumulationTrade) => void;
  onBack: () => void;
}

function todayString(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate(),
  ).padStart(2, "0")}`;
}

/** 内联正文编辑：只在点「编辑」时变成 textarea，避免整页都是输入框 */
function ProseEditor({
  title,
  icon,
  value,
  onSave,
}: {
  title: string;
  icon: string;
  value: string;
  onSave: (text: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  const save = async () => {
    await onSave(draft);
    setEditing(false);
    new Notice(t("acc.detail.textSaved"));
  };

  return (
    <div className="finance-section">
      <CardHeader
        icon={icon}
        title={title}
        actions={
          editing ? (
            <CardIconButton
              icon="check"
              label={t("acc.detail.textSave")}
              onClick={save}
            />
          ) : (
            <CardIconButton
              icon="pencil"
              label={t("acc.detail.textEdit")}
              onClick={() => {
                setDraft(value);
                setEditing(true);
              }}
            />
          )
        }
      />
      {editing ? (
        <textarea
          className="finance-acc-prose-input"
          value={draft}
          rows={6}
          onChange={(event) => setDraft(event.target.value)}
        />
      ) : value.trim() ? (
        <pre className="finance-acc-prose">{value}</pre>
      ) : (
        <p className="finance-empty">{t("acc.empty.text")}</p>
      )}
    </div>
  );
}

export function AccumulationDetail({
  store,
  plan,
  maskNumbers,
  premiums,
  onEditPlan,
  onOpenTrade,
  onBack,
}: AccumulationDetailProps) {
  const mask = (text: string) => (maskNumbers ? "***" : text);

  const views = buildStageViews(plan);
  const metrics = computePlanMetrics(plan);
  const budget = budgetCheck(plan);
  const next = nextAction(plan, views);
  const compareRows = buildCompareRows(plan, views);
  const drawdown = computeDrawdown(plan);
  const status = derivePlanStatus(plan, views);
  const broken = store.isBroken(plan.id);
  const premium = findEtfPremium(premiums, plan.symbol);
  const premiumHigh = isPremiumHigh(premium);

  const stageLabelOf = (stageOrder: number | null) => {
    if (stageOrder === null) return "—";
    const stage = plan.stages.find((item) => item.order === stageOrder);
    return stage ? `${stage.order}. ${stage.label}` : `#${stageOrder}`;
  };

  const adjustStage = async (
    stageOrder: number,
    patch: Partial<AccumulationStage>,
    adjustments: PlanAdjustment[],
  ) => {
    const stages = plan.stages.map((stage) =>
      stage.order === stageOrder ? { ...stage, ...patch } : stage,
    );
    await store.updatePlan(plan.id, { stages }, adjustments);
  };

  const handleSkip = async (stageOrder: number) => {
    const reason = prompt(t("acc.action.skipPrompt")) ?? "";
    const stage = plan.stages.find((item) => item.order === stageOrder);
    await adjustStage(
      stageOrder,
      { skippedAt: todayString(), skipReason: reason },
      stage
        ? [
            {
              date: todayString(),
              stageOrder,
              field: "skipped",
              before: "pending",
              after: reason || "skipped",
              note: "",
            },
          ]
        : [],
    );
  };

  const handleConfirm = async (stageOrder: number) => {
    await adjustStage(
      stageOrder,
      { confirmedAt: todayString() },
      [
        {
          date: todayString(),
          stageOrder,
          field: "confirmedAt",
          before: "",
          after: todayString(),
          note: t("acc.action.markConfirmed"),
        },
      ],
    );
  };

  const handleArchive = async () => {
    if (!confirm(t("acc.action.archiveConfirm"))) return;
    await store.archivePlan(plan.id);
    new Notice(t("acc.action.archived"));
    onBack();
  };

  const handleDelete = async () => {
    if (!confirm(t("acc.action.deleteConfirm"))) return;
    try {
      await store.deletePlan(plan.id);
      onBack();
    } catch {
      new Notice(t("acc.action.deleteFailed"));
    }
  };

  const pnl = metrics.unrealizedPnlCents;
  const pnlClass = pnl > 0 ? "finance-up" : pnl < 0 ? "finance-down" : "";

  // 「距触发」用「低于 / 高于」而不是带符号的百分数：负号在这语境里读不出方向
  const distanceText =
    next === null || next.distancePct === null
      ? "—"
      : Math.abs(next.distancePct) < 0.005
        ? formatPct(0)
        : next.distancePct < 0
          ? t("acc.detail.next.below", { pct: `${Math.abs(next.distancePct).toFixed(2)}%` })
          : t("acc.detail.next.above", { pct: `${next.distancePct.toFixed(2)}%` });

  const metricItems: Array<{ label: string; value: string; className?: string }> = [
    { label: t("acc.detail.metric.totalBudget"), value: mask(formatCents(metrics.totalBudgetCents)) },
    { label: t("acc.detail.metric.invested"), value: mask(formatCents(metrics.investedCents)) },
    {
      label: t("acc.detail.metric.remaining"),
      value: mask(formatCents(metrics.remainingBudgetCents)),
      // 负的剩余预算 = 超投，用警示色而不是「跌绿」
      className: metrics.remainingBudgetCents < 0 ? "finance-acc-over" : undefined,
    },
    { label: t("acc.detail.metric.usage"), value: mask(formatPctPlain(metrics.usageRate, 1)) },
    { label: t("acc.detail.metric.shares"), value: mask(formatPrice(metrics.shares, 6)) },
    {
      label: t("acc.detail.metric.avgCost"),
      value: metrics.shares > 0 ? mask(formatPrice(metrics.avgCost, 3)) : "—",
    },
    {
      label: t("acc.detail.metric.price"),
      value: plan.currentPrice > 0 ? mask(formatPrice(plan.currentPrice)) : "—",
    },
    {
      label: t("acc.detail.metric.marketValue"),
      value: metrics.marketValueCents > 0 ? mask(formatCents(metrics.marketValueCents)) : "—",
    },
    { label: t("acc.detail.metric.pnl"), value: mask(formatCents(pnl, { sign: true })), className: pnlClass },
    {
      label: t("acc.detail.metric.pnlRate"),
      value: metrics.shares > 0 ? mask(formatPct(metrics.unrealizedPct)) : "—",
      className: pnlClass,
    },
  ];

  const adjustmentColumns: Column<PlanAdjustment>[] = [
    { key: "date", header: t("acc.trade.date"), cell: (row) => row.date },
    {
      key: "stage",
      header: t("acc.compare.col.stage"),
      cell: (row) => (row.stageOrder === 0 ? t("acc.detail.overview") : `#${row.stageOrder}`),
    },
    { key: "field", header: t("acc.compare.col.deviation"), cell: (row) => row.field },
    {
      key: "change",
      header: t("acc.detail.compare"),
      cell: (row) => `${row.before || "—"} → ${row.after || "—"}`,
    },
    { key: "note", header: t("acc.trade.note"), cell: (row) => row.note || "—" },
  ];

  return (
    <FormPage
      bare
      onBack={onBack}
      title={
        <>
          {plan.name}
          <span className="finance-holding-symbol">{plan.symbol}</span>
        </>
      }
      titleText={`${plan.name} ${plan.symbol}`}
      chips={<AccBadge status={status} kind="plan" />}
      actions={
        <>
          <PageAction
            icon="pencil"
            label={t("acc.action.editPlan")}
            onClick={() => onEditPlan(plan)}
            disabled={broken}
          />
          <PageAction
            icon="archive"
            label={t("acc.action.archive")}
            onClick={handleArchive}
            disabled={broken}
          />
          <PageAction
            icon="trash-2"
            label={t("acc.action.delete")}
            onClick={handleDelete}
            danger
          />
        </>
      }
    >

      {broken ? (
        <p className="finance-acc-warning">
          <Icon name="alert-triangle" /> {t("acc.warning.broken")}
        </p>
      ) : null}

      {budget.overInvested ? (
        <p className="finance-acc-warning">{t("acc.warning.overInvested")}</p>
      ) : null}

      <div className="finance-section">
        <CardHeader
          icon="gauge"
          title={t("acc.detail.overview")}
          chips={
            <CardChip>
              {marketLabel(plan.market)} · {assetTypeLabel(plan.assetType)} · {plan.currency}
            </CardChip>
          }
        />
        <div className="finance-acc-metric-grid">
          {metricItems.map((item) => (
            <div className="finance-acc-metric" key={item.label}>
              <span className="finance-acc-metric-label">{item.label}</span>
              <span className={`finance-acc-metric-value ${item.className ?? ""}`}>
                {item.value}
              </span>
            </div>
          ))}
        </div>
        <div className="finance-acc-usage">
          <AccProgress value={metrics.usageRate} over={budget.overInvested} />
          <span className="finance-acc-muted">
            {t("acc.form.unallocated")} {mask(formatCents(budget.unallocatedCents))}
          </span>
        </div>
      </div>

      <div className="finance-section">
        <CardHeader icon="target" title={t("acc.detail.next.title")} />
        {next ? (
          <div className="finance-acc-next" data-reached={next.priceReached ? "true" : undefined}>
            <div className="finance-acc-next-item">
              <span className="finance-acc-metric-label">{t("acc.detail.next.stage")}</span>
              <span className="finance-acc-metric-value">
                {next.stageOrder}. {next.label}
              </span>
            </div>
            <div className="finance-acc-next-item">
              <span className="finance-acc-metric-label">{t("acc.detail.next.trigger")}</span>
              <span className="finance-acc-metric-value">{mask(formatPrice(next.triggerPrice))}</span>
            </div>
            <div className="finance-acc-next-item">
              <span className="finance-acc-metric-label">{t("acc.detail.metric.price")}</span>
              <span className="finance-acc-metric-value">
                {plan.currentPrice > 0 ? mask(formatPrice(plan.currentPrice)) : "—"}
              </span>
            </div>
            <div className="finance-acc-next-item">
              <span className="finance-acc-metric-label">{t("acc.detail.next.distance")}</span>
              <span className="finance-acc-metric-value">{distanceText}</span>
            </div>
            <div className="finance-acc-next-item">
              <span className="finance-acc-metric-label">{t("acc.detail.next.planned")}</span>
              <span className="finance-acc-metric-value">{mask(formatCents(next.plannedCents))}</span>
            </div>
            <div className="finance-acc-next-item">
              <span className="finance-acc-metric-label">{t("acc.detail.next.remaining")}</span>
              <span className="finance-acc-metric-value">
                {mask(formatCents(next.remainingBudgetCents))}
              </span>
            </div>

            {premium ? (
              <p className={`finance-acc-premium ${premiumHigh ? "is-warning" : ""}`}>
                <Icon name={premiumHigh ? "alert-triangle" : "info"} />
                <span>
                  {t(
                    premiumHigh ? "acc.detail.premiumHigh" : "acc.detail.premiumNormal",
                    {
                      pct: formatPercent(premium.premium),
                      threshold: ETF_PREMIUM_WARN_PCT,
                    },
                  )}
                  {" · "}
                  {t("acc.detail.premiumUpdated", { date: premium.updatedAt.slice(0, 10) })}
                </span>
              </p>
            ) : null}

            <div className="finance-acc-next-actions">
              {next.needsManualConfirm ? (
                <button
                  className="finance-btn finance-btn-cta"
                  onClick={() => handleConfirm(next.stageOrder)}
                >
                  <Icon name="check" />
                  <span className="finance-btn-label">{t("acc.detail.next.btn.confirm")}</span>
                </button>
              ) : null}
              <button
                className="finance-btn"
                onClick={() => onOpenTrade(plan.id)}
                disabled={broken}
              >
                <Icon name="plus" />
                <span className="finance-btn-label">{t("acc.detail.next.btn.trade")}</span>
              </button>
              <button
                className="finance-btn"
                onClick={() => handleSkip(next.stageOrder)}
                disabled={broken}
              >
                <Icon name="x" />
                <span className="finance-btn-label">{t("acc.detail.next.btn.skip")}</span>
              </button>
            </div>

            <p className="finance-acc-next-hint">
              {next.priceReached
                ? t("acc.detail.next.reached")
                : next.needsManualConfirm
                  ? t("acc.detail.next.confirmHint")
                  : ""}
            </p>
          </div>
        ) : (
          <p className="finance-empty">{t("acc.detail.next.none")}</p>
        )}
      </div>

      <div className="finance-section">
        <CardHeader icon="git-commit" title={t("acc.detail.stages")} />
        <StageTimeline
          views={views}
          maskNumbers={maskNumbers}
          onRecord={() => onOpenTrade(plan.id)}
          onSkip={handleSkip}
          onConfirm={handleConfirm}
        />
      </div>

      <div className="finance-section">
        <CardHeader icon="columns" title={t("acc.detail.compare")} />
        <AccumulationCompare
          rows={compareRows}
          totalBudgetCents={plan.totalBudgetCents}
          maskNumbers={maskNumbers}
        />
      </div>

      <div className="finance-section">
        <CardHeader
          icon="list"
          title={t("acc.detail.trades")}
          actions={
            <CardIconButton
              icon="plus"
              label={t("acc.action.addTrade")}
              onClick={() => onOpenTrade(plan.id)}
              disabled={broken}
            />
          }
        />
        <AccumulationTrades
          trades={store.getTrades(plan.id)}
          stageLabelOf={stageLabelOf}
          maskNumbers={maskNumbers}
          onAdd={() => onOpenTrade(plan.id)}
          onEdit={(trade) => onOpenTrade(plan.id, trade)}
          onDelete={(tradeId) => void store.deleteTrade(plan.id, tradeId)}
        />
      </div>

      <div className="finance-section">
        <CardHeader
          icon="trending-down"
          title={t("acc.detail.price.title")}
          aside={
            drawdown.incomplete ? (
              t("acc.warning.incomplete")
            ) : (
              <>
                <span>
                  {t("acc.detail.maxLoss")} {formatPct(drawdown.maxLossPct)}
                </span>
                <span>
                  {t("acc.detail.maxGain")} {formatPct(drawdown.maxGainPct)}
                </span>
              </>
            )
          }
        />
        <AccumulationPriceInline
          plan={plan}
          onSave={(date, price) => store.setPrice(plan.id, price, date)}
        />
      </div>

      <div className="finance-section">
        <CardHeader icon="history" title={t("acc.detail.adjustments")} />
        <DataTable
          columns={adjustmentColumns}
          rows={store.getAdjustments(plan.id)}
          rowKey={(row) => `${row.date}-${row.stageOrder}-${row.field}`}
          stickyLabel={false}
          emptyText={t("acc.empty.text")}
        />
      </div>

      <ProseEditor
        title={t("acc.detail.logic")}
        icon="file-text"
        value={plan.logic}
        onSave={(text) => store.setSectionText(plan.id, "logic", text)}
      />

      <ProseEditor
        title={t("acc.detail.review")}
        icon="book-open"
        value={plan.review}
        onSave={(text) => store.setSectionText(plan.id, "review", text)}
      />
    </FormPage>
  );
}

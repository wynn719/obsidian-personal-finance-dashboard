import { useState } from "react";
import { Notice } from "obsidian";
import {
  budgetCheck,
  buildStageViews,
  derivePlanStatus,
  nextAction,
  planProgressPct,
} from "../../../accumulation/calc";
import { formatCents, formatPctPlain, formatPrice } from "../../../accumulation/money";
import type {
  AccumulationPlan,
  AccumulationStage,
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
import { AccProgress } from "./accumulation-progress";
import { StageTimeline } from "./accumulation-stage-timeline";
import { marketLabel, assetTypeLabel } from "./labels";

interface AccumulationDetailProps {
  store: AccumulationStore;
  plan: AccumulationPlan;
  maskNumbers: boolean;
  /** 缓存的场内 ETF 溢价（Misc.md）；没有拉到过就是空数组 */
  premiums: EtfPremiumRow[];
  onEditPlan: (plan: AccumulationPlan) => void;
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
  onBack,
}: AccumulationDetailProps) {
  const mask = (text: string) => (maskNumbers ? "***" : text);

  const views = buildStageViews(plan);
  const budget = budgetCheck(plan);
  const progress = planProgressPct(views);
  const next = nextAction(plan, views);
  const status = derivePlanStatus(plan, views);
  const broken = store.isBroken(plan.id);
  const premium = findEtfPremium(premiums, plan.symbol);
  const premiumHigh = isPremiumHigh(premium);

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
          note: t("acc.action.markCompleted"),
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

  const metricItems: Array<{ label: string; value: string; className?: string }> = [
    { label: t("acc.detail.metric.totalBudget"), value: mask(formatCents(budget.totalBudgetCents)) },
    { label: t("acc.form.reserved"), value: mask(formatCents(budget.reservedCents)) },
    { label: t("acc.form.deployable"), value: mask(formatCents(budget.deployableCents)) },
    { label: t("acc.form.allocated"), value: mask(formatCents(budget.allocatedCents)) },
    {
      label: t("acc.form.unallocated"),
      value: mask(formatCents(budget.unallocatedCents)),
      className: budget.unallocatedCents < 0 ? "finance-acc-over" : undefined,
    },
    {
      label: t("acc.detail.metric.stageProgress"),
      value: mask(formatPctPlain(progress, 1)),
    },
  ];

  const adjustmentColumns: Column<PlanAdjustment>[] = [
    { key: "date", header: t("acc.adjust.date"), cell: (row) => row.date },
    {
      key: "stage",
      header: t("acc.adjust.stage"),
      cell: (row) => (row.stageOrder === 0 ? t("acc.detail.overview") : `#${row.stageOrder}`),
    },
    { key: "field", header: t("acc.adjust.field"), cell: (row) => row.field },
    {
      key: "change",
      header: t("acc.adjust.change"),
      cell: (row) => `${row.before || "—"} → ${row.after || "—"}`,
    },
    { key: "note", header: t("acc.adjust.note"), cell: (row) => row.note || "—" },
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

      {budget.overAllocated ? (
        <p className="finance-acc-warning">{t("acc.warning.overBudget")}</p>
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
          <AccProgress value={progress} over={budget.overAllocated} />
          <span className="finance-acc-muted">
            {t("acc.form.unallocated")} {mask(formatCents(budget.unallocatedCents))}
          </span>
        </div>
      </div>

      <div className="finance-section">
        <CardHeader icon="target" title={t("acc.detail.next.title")} />
        {next ? (
          <div className="finance-acc-next">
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
              <span className="finance-acc-metric-label">{t("acc.detail.next.planned")}</span>
              <span className="finance-acc-metric-value">{mask(formatCents(next.plannedCents))}</span>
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
              <button
                className="finance-btn finance-btn-cta"
                onClick={() => handleConfirm(next.stageOrder)}
                disabled={broken}
              >
                <Icon name="check" />
                <span className="finance-btn-label">
                  {next.needsManualConfirm
                    ? t("acc.detail.next.btn.confirm")
                    : t("acc.action.markCompleted")}
                </span>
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

            {next.needsManualConfirm ? (
              <p className="finance-acc-next-hint">{t("acc.detail.next.confirmHint")}</p>
            ) : null}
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
          onSkip={handleSkip}
          onConfirm={handleConfirm}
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

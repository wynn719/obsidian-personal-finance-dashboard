import { formatCents, formatPct, formatPrice } from "../../../accumulation/money";
import type { StageView } from "../../../accumulation/types";
import { t } from "../../../i18n";
import { Icon } from "../../infra/icon";
import { AccBadge } from "./accumulation-badge";

interface StageTimelineProps {
  views: StageView[];
  maskNumbers: boolean;
  onSkip: (stageOrder: number) => void;
  onConfirm: (stageOrder: number) => void;
}

/**
 * 阶段时间线：纯 CSS 竖线 + 节点。
 * 计划额加粗，触发价与跌幅并排；完成/跳过由用户手动标记，不读取行情。
 */
export function StageTimeline({ views, maskNumbers, onSkip, onConfirm }: StageTimelineProps) {
  const mask = (text: string) => (maskNumbers ? "***" : text);

  if (views.length === 0) {
    return <p className="finance-empty">{t("acc.form.err.stageEmpty")}</p>;
  }

  return (
    <div className="finance-acc-timeline">
      {views.map((view) => {
        const { stage } = view;
        const settled = view.status !== "pending";
        return (
          <div
            className="finance-acc-timeline-item"
            key={stage.order}
            data-status={view.status}
          >
            <span className="finance-acc-dot" data-status={view.status} />

            <span className="finance-acc-stage-main">
              <span className="finance-acc-stage-title">
                <span className="finance-acc-stage-label">
                  {stage.order}. {stage.label}
                </span>
                <AccBadge status={view.status} />
              </span>

              <span className="finance-acc-stage-meta">
                <span>
                  {t("acc.stage.col.trigger")} {mask(formatPrice(view.triggerPrice))}
                </span>
                {stage.triggerMode === "drop" ? (
                  <span className="finance-acc-muted">{formatPct(-stage.dropPct)}</span>
                ) : null}
                <span>
                  {t("acc.stage.col.planned")}{" "}
                  <span className="finance-acc-amount-plan">
                    {mask(formatCents(stage.plannedCents))}
                  </span>
                </span>
                {stage.confirmedAt ? (
                  <span className="finance-acc-muted">
                    {t("acc.stage.col.confirmedDate")} {stage.confirmedAt}
                  </span>
                ) : null}
                {stage.skipReason ? (
                  <span className="finance-acc-muted">{stage.skipReason}</span>
                ) : null}
              </span>
            </span>

            <span className="finance-acc-stage-actions">
              {!settled ? (
                <>
                  <button
                    className="finance-btn-small"
                    onClick={() => onConfirm(stage.order)}
                    title={t("acc.action.markCompleted")}
                  >
                    <Icon name="check" />
                  </button>
                  <button
                    className="finance-btn-small"
                    onClick={() => onSkip(stage.order)}
                    title={t("acc.action.skip")}
                  >
                    <Icon name="x" />
                  </button>
                </>
              ) : null}
            </span>
          </div>
        );
      })}
    </div>
  );
}

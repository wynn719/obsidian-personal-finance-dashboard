import { useState } from "react";
import { Notice } from "obsidian";
import { useLayout } from "../infra/responsive";
import { t } from "../../i18n";
import { refreshMarketTurnover } from "../../use-cases/refresh-market-data";
import {
  formatClockTime,
  formatPercent,
  formatTurnoverYi,
} from "../../shared/format";
import { MarketTurnoverChart } from "../infra/chart";
import { CardChip, CardHeader, CardIconButton } from "./common/card-header";
import type { DataStore } from "../../storage/finance-repository";

/**
 * 两市成交额 / 恒生科技成交额卡（独立模块）。
 *
 * 全端都显示：两市成交额 + 较上日同期增减幅 + 恒生科技成交额。
 * 桌面 / compact 额外显示本周每日成交额柱状图；移动端只保留三块主数据。
 *
 * 自动刷新只在打开插件后发生一次（见 refresh-market-data 的
 * `turnoverAttempted`），之后由卡头刷新按钮手动触发——不做轮询。
 *
 * Chart.js 在 `display:none` 容器里会以 0 宽初始化且不恢复；工作台面板
 * 常驻挂载，所以图表必须等 `active`（当前 tab 为工作台）且非 mobile 时才挂载。
 */
export function MarketTurnoverSection({
  store,
  active,
}: MarketTurnoverSectionProps) {
  const [refreshing, setRefreshing] = useState(false);
  const { layout } = useLayout();
  const wide = layout !== "mobile";
  const snapshot = store.getMarketTurnover();

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await refreshMarketTurnover(store);
    } catch (e) {
      console.error("Finance Dashboard: market turnover refresh failed", e);
      new Notice(t("market.refreshFailed"));
    } finally {
      setRefreshing(false);
    }
  };

  const compareLabel = snapshot
    ? snapshot.compareBasis === "same-time"
      ? t("marketTurnover.compare.sameTime")
      : t("marketTurnover.compare.fullDay")
    : "";
  const deltaClass =
    snapshot?.aShareChangePct !== undefined
      ? snapshot.aShareChangePct > 0
        ? "is-up"
        : snapshot.aShareChangePct < 0
          ? "is-down"
          : ""
      : "";
  const weekFirst = snapshot?.week[0]?.date.slice(5);
  const weekLast = snapshot?.week[snapshot.week.length - 1]?.date.slice(5);

  return (
    <div className="finance-section finance-market-section finance-turnover-section">
      <CardHeader
        icon="bar-chart-3"
        title={t("marketTurnover.title")}
        chips={
          snapshot ? (
            <>
              <CardChip>{snapshot.tradeDate.slice(5)}</CardChip>
              {snapshot.live ? (
                <CardChip live title={t("marketTurnover.liveHint")}>
                  {t("marketTurnover.live")}
                </CardChip>
              ) : (
                <CardChip title={t("marketTurnover.closedHint")}>
                  {t("marketTurnover.closed")}
                </CardChip>
              )}
            </>
          ) : null
        }
        aside={
          snapshot && wide
            ? t("market.updatedAt", {
                time: formatClockTime(snapshot.updatedAt),
              })
            : null
        }
        actions={
          <CardIconButton
            icon="refresh-cw"
            label={t("marketTurnover.btn.refresh")}
            onClick={handleRefresh}
            disabled={refreshing}
            spinning={refreshing}
          />
        }
      />

      {snapshot ? (
        <div className="finance-turnover-body">
          <div className="finance-turnover-hero">
            <div className="finance-turnover-main">
              <span className="finance-turnover-k">
                {t("marketTurnover.label.aShare")}
              </span>
              <div className="finance-turnover-value-row">
                <span className="finance-turnover-v">
                  {formatTurnoverYi(snapshot.aShareYi)}
                </span>
                {snapshot.aShareChangePct !== undefined ? (
                  <>
                    <span
                      className={`finance-turnover-delta ${deltaClass}`}
                      title={t("marketTurnover.compareHint")}
                    >
                      {formatPercent(snapshot.aShareChangePct)}
                    </span>
                    <span className="finance-turnover-compare">
                      {compareLabel}
                    </span>
                  </>
                ) : (
                  <span
                    className="finance-turnover-compare"
                    title={t("marketTurnover.compareUnavailable")}
                  >
                    —
                  </span>
                )}
              </div>
            </div>

            {snapshot.hsTechYi !== undefined ? (
              <div
                className="finance-turnover-secondary"
                title={t("marketTurnover.hsTechHint")}
              >
                <span className="finance-turnover-k">
                  {t("marketTurnover.label.hsTech")}
                </span>
                <span className="finance-turnover-v2">
                  {formatTurnoverYi(snapshot.hsTechYi, "HKD")}
                </span>
              </div>
            ) : null}
          </div>

          {wide && active ? (
            <div className="finance-turnover-chart-box">
              <div className="finance-turnover-chart-head">
                <span>{t("marketTurnover.weekTrend")}</span>
                {weekFirst ? (
                  <span>
                    {weekFirst === weekLast
                      ? weekFirst
                      : `${weekFirst} – ${weekLast}`}
                  </span>
                ) : null}
              </div>
              {snapshot.week.length > 0 ? (
                <div className="finance-turnover-chart">
                  <MarketTurnoverChart data={snapshot.week} />
                </div>
              ) : (
                <p className="finance-empty finance-turnover-week-empty">
                  {t("marketTurnover.weekEmpty")}
                </p>
              )}
            </div>
          ) : null}
        </div>
      ) : (
        <p className="finance-empty">{t("marketTurnover.empty")}</p>
      )}
    </div>
  );
}

export interface MarketTurnoverSectionProps {
  store: DataStore;
  /** True only while the Workbench tab is visible (avoids 0-width Chart.js). */
  active: boolean;
}

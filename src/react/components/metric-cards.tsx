import { formatCurrencyCompact, formatChange, formatPercent } from "../../shared/format";
import { t } from "../../i18n";
import type { PeriodDashboardMetrics } from "../../domain/calculator";

/** 把 "463.36万" 拆成数值与单位，供 hero 卡分级排版（单位降为小号后缀） */
function splitCompact(value: string): { num: string; unit: string } {
  const m = value.match(/^([+-]?[\d,.]+)(.*)$/);
  if (!m) return { num: value, unit: "" };
  return { num: m[1], unit: m[2] };
}

/**
 * 主页总资产卡：只保留时点数据（总资产 + 环比），和统计周期解耦。
 * 时间口径固定为全局最新快照，不跟随资产配置 tab 的周期选择器。
 */
export function TotalAssetsCard({ metrics, maskNumbers }: MetricCardsProps) {
  const mask = (v: string) => (maskNumbers ? "***" : v);
  const up = metrics.momChange >= 0;
  const { num, unit } = splitCompact(formatCurrencyCompact(metrics.totalAssets));

  return (
    <div className="finance-hero finance-hero-current" data-span="2">
      <div className="finance-hero-top">
        <div className="finance-hero-main">
          <span className="finance-hero-label">
            {t("metrics.totalAssets")}
            <span className="finance-section-meta">
              {metrics.asOfMonth
                ? t("allocation.asOf", { month: metrics.asOfMonth })
                : t("period.noSnapshot")}
            </span>
          </span>
          <div className="finance-hero-value">
            {mask(num)}
            {unit ? <span className="finance-hero-unit">{unit}</span> : null}
          </div>
        </div>
        <div className="finance-hero-mom">
          <span className={`finance-hero-badge ${up ? "is-up" : "is-down"}`}>
            {mask(formatPercent(metrics.momPercent))}
          </span>
          <span className={`finance-hero-delta ${up ? "is-up" : "is-down"}`}>
            {t("metrics.momChange")} {mask(formatChange(metrics.momChange))}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * 资产配置周期指标带：只保留随整个区间汇总的收入 / 支出 / 结余 / 股息。
 * 总资产与环比已拆到主页，不再在这里重复。
 */
export function PeriodMetricsCard({ metrics, maskNumbers }: MetricCardsProps) {
  const mask = (v: string) => (maskNumbers ? "***" : v);

  const cells: { label: string; value: string; tone?: "up" | "down" }[] = [
    {
      label: t("metrics.periodIncome"),
      value: mask(formatCurrencyCompact(metrics.periodIncome)),
    },
    {
      label: t("metrics.periodExpense"),
      value: mask(formatCurrencyCompact(metrics.periodExpense)),
    },
    {
      label: t("metrics.periodSurplus"),
      value: mask(formatCurrencyCompact(metrics.periodSurplus)),
      tone: metrics.periodSurplus >= 0 ? "up" : "down",
    },
    {
      label: t("metrics.periodDividends"),
      value: mask(formatCurrencyCompact(metrics.periodDividends)),
      tone: metrics.periodDividends >= 0 ? "up" : "down",
    },
  ];

  return (
    <div className="finance-section finance-period-metrics" data-span="2">
      <div className="finance-hero-strip">
        {cells.map((c) => (
          <div className="finance-hero-cell" key={c.label}>
            <span className="finance-hero-cell-label">{c.label}</span>
            <span
              className={`finance-hero-cell-value${
                c.tone ? ` is-${c.tone}` : ""
              }`}
            >
              {c.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export interface MetricCardsProps {
  metrics: PeriodDashboardMetrics;
  maskNumbers: boolean;
}

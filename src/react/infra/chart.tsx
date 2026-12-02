import { Chart, registerables, type ChartConfiguration } from "chart.js";
import { useEffect, useMemo, useRef } from "react";
import { formatCurrencyCompact, formatTurnoverYi } from "../../shared/format";
import { t } from "../../i18n";
import type { AssetSnapshot, MarketTurnoverDay } from "../../domain/models";
import type { MonthlyCashFlowRow, MonthlyTotalAssetsRow } from "../../domain/calculator";

Chart.register(...registerables);

/**
 * 图表文字画在 canvas 上，不继承 CSS 字体 —— 不做这一步，图例/刻度/提示框会回落成
 * Chart.js 自带的 Helvetica。这里把 styles.css 里的 --fd-font-sans 灌进 Chart.js
 * 默认值，保证图表和页面正文同一字形（中文同样回落到 PingFang SC）。
 */
function getFontFamily(): string {
  const fromCss = getComputedStyle(document.documentElement)
    .getPropertyValue("--fd-font-sans")
    .trim()
    // 声明里为了可读性换过行，canvas 的 font 字符串不需要这些空白
    .replace(/\s+/g, " ");
  return (
    fromCss ||
    '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif'
  );
}

Chart.defaults.font.family = getFontFamily();

// 方案 D「Obsidian 融合」：Tailwind 400 档低饱和色 + 统一 0.85 透明度，
// 与 Obsidian 明/暗主题背景自然融合；白字标签对比度仍充足。
const CHART_COLORS = [
  "rgba(96, 165, 250, 0.85)", // blue 400
  "rgba(74, 222, 128, 0.85)", // green 400
  "rgba(251, 191, 36, 0.85)", // amber 400
  "rgba(167, 139, 250, 0.85)", // violet 400
  "rgba(34, 211, 238, 0.85)", // cyan 400
  "rgba(244, 114, 182, 0.85)", // pink 400
  "rgba(251, 146, 60, 0.85)", // orange 400
];

function getBgSecondary(): string {
  return (
    getComputedStyle(document.body)
      .getPropertyValue("--background-secondary")
      .trim() || "#ffffff"
  );
}

function getThemeColor(variable: string, fallback: string): string {
  return (
    getComputedStyle(document.body).getPropertyValue(variable).trim() || fallback
  );
}

/**
 * Chart axis labels: "04" inside one year, "25-11" when the selected period
 * crosses a year boundary. Tooltips still show the full month.
 */
function chartMonthLabels(data: Array<{ month: string }>): string[] {
  if (data.length === 0) return [];
  const crossYear =
    data[0].month.substring(0, 4) !==
    data[data.length - 1].month.substring(0, 4);
  return data.map((d) =>
    crossYear ? d.month.substring(2) : d.month.substring(5),
  );
}

/** 通用 Chart.js 容器：config 变化时销毁旧实例并重建。 */
export function ChartCanvas({ config }: { config: ChartConfiguration }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart | null>(null);
  useEffect(() => {
    if (!canvasRef.current) return;
    chartRef.current = new Chart(canvasRef.current, config);
    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [config]);
  return <canvas ref={canvasRef} />;
}

export function EmptyState() {
  return <p className="finance-empty">{t("chart.noData")}</p>;
}

export { CHART_COLORS, getBgSecondary };

// ============================================================
// Pie — 资产分布环形图
// ============================================================

export function PieChart({ snapshot, maskNumbers }: PieChartProps) {
  const filtered = useMemo(
    () => snapshot?.categories.filter((c) => c.amount > 0) ?? [],
    [snapshot],
  );

  const config = useMemo<ChartConfiguration>(() => {
    const total = snapshot?.totalAssets ?? 0;
    const mutedColor = getThemeColor("--text-muted", "#858b94");
    return {
      type: "doughnut",
      data: {
        labels: filtered.map((c) => c.category),
        datasets: [
          {
            data: filtered.map((c) => c.amount),
            backgroundColor: CHART_COLORS.slice(0, filtered.length),
            borderWidth: 2,
            borderColor: getBgSecondary(),
            hoverBorderWidth: 3,
            hoverOffset: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "55%",
        plugins: {
          tooltip: {
            backgroundColor: "rgba(15, 23, 42, 0.9)",
            titleColor: "#f8fafc",
            bodyColor: "#e2e8f0",
            borderColor: "rgba(255, 255, 255, 0.1)",
            borderWidth: 1,
            cornerRadius: 8,
            padding: 10,
            callbacks: {
              label: (ctx) => {
                if (maskNumbers) return ` ${ctx.label}: ***`;
                const value = ctx.parsed as number;
                const pct = total > 0 ? ((value / total) * 100).toFixed(2) : "0";
                return ` ${ctx.label}: ¥${formatCurrencyCompact(value)} (${pct}%)`;
              },
            },
          },
          legend: {
            position: "bottom",
            labels: {
              padding: 16,
              usePointStyle: true,
              pointStyle: "circle",
              color: mutedColor,
              font: { size: 11 },
            },
          },
        },
      },
    };
  }, [filtered, snapshot, maskNumbers]);

  if (!snapshot || filtered.length === 0) return <EmptyState />;
  return <ChartCanvas config={config} />;
}

// ============================================================
// Bar — 月度收支 + 净现金流
// ============================================================

export function BarChart({ data, maskNumbers }: BarChartProps) {
  const config = useMemo<ChartConfiguration>(() => {
    return {
      type: "bar",
      data: {
        labels: chartMonthLabels(data),
        datasets: [
          {
            label: t("chart.income"),
            data: data.map((d) => d.income),
            backgroundColor: "rgba(239, 138, 138, 0.68)",
            hoverBackgroundColor: "rgba(239, 138, 138, 0.82)",
            borderRadius: 4,
            borderSkipped: false,
          },
          {
            label: t("chart.expense"),
            data: data.map((d) => d.expense),
            backgroundColor: "rgba(125, 201, 143, 0.68)",
            hoverBackgroundColor: "rgba(125, 201, 143, 0.82)",
            borderRadius: 4,
            borderSkipped: false,
          },
          {
            label: t("chart.netCashFlow"),
            data: data.map((d) => d.netCashFlow),
            type: "line",
            borderColor: "rgba(110, 168, 239, 0.9)",
            backgroundColor: "rgba(110, 168, 239, 0.1)",
            borderWidth: 2.25,
            pointRadius: 3.5,
            pointBackgroundColor: "rgba(110, 168, 239, 0.9)",
            pointBorderColor: "#ffffff",
            pointBorderWidth: 2,
            pointHoverRadius: 6,
            tension: 0.3,
            fill: false,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          tooltip: {
            backgroundColor: "rgba(15, 23, 42, 0.9)",
            titleColor: "#f8fafc",
            bodyColor: "#e2e8f0",
            borderColor: "rgba(255, 255, 255, 0.1)",
            borderWidth: 1,
            cornerRadius: 8,
            padding: 10,
            callbacks: {
              title: (items) => {
                const index = items[0]?.dataIndex;
                return index === undefined ? "" : data[index]?.month ?? "";
              },
              label: (ctx) =>
                maskNumbers
                  ? ` ${ctx.dataset.label}: ***`
                  : ` ${ctx.dataset.label}: ¥${formatCurrencyCompact((ctx.parsed as { y: number }).y ?? 0)}`,
            },
          },
          legend: {
            position: "bottom",
            labels: {
              padding: 16,
              usePointStyle: true,
              pointStyle: "circle",
              font: { size: 11 },
            },
          },
        },
        scales: {
          x: { grid: { display: false } },
          y: {
            beginAtZero: true,
            grid: { color: "rgba(148, 163, 184, 0.1)" },
            ticks: {
              callback: (value) =>
                maskNumbers ? "***" : "¥" + formatCurrencyCompact(value as number),
            },
          },
        },
      },
    };
  }, [data, maskNumbers]);

  if (data.every((d) => d.income === 0 && d.expense === 0)) return <EmptyState />;
  return <ChartCanvas config={config} />;
}

// ============================================================
// Line — 月度总资产趋势
// ============================================================

export function TotalAssetsChart({ data, maskNumbers }: TotalAssetsChartProps) {
  const config = useMemo<ChartConfiguration>(() => {
    return {
      type: "line",
      data: {
        labels: chartMonthLabels(data),
        datasets: [
          {
            label: t("chart.monthlyTotalAssets"),
            data: data.map((d) => d.totalAssets),
            borderColor: "rgba(110, 168, 239, 0.92)",
            backgroundColor: "rgba(110, 168, 239, 0.12)",
            borderWidth: 2.25,
            pointRadius: 3.5,
            pointBackgroundColor: "rgba(110, 168, 239, 0.92)",
            pointBorderColor: "#ffffff",
            pointBorderWidth: 2,
            pointHoverRadius: 6,
            tension: 0.3,
            fill: true,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          tooltip: {
            backgroundColor: "rgba(15, 23, 42, 0.9)",
            titleColor: "#f8fafc",
            bodyColor: "#e2e8f0",
            borderColor: "rgba(255, 255, 255, 0.1)",
            borderWidth: 1,
            cornerRadius: 8,
            padding: 10,
            callbacks: {
              title: (items) => {
                const index = items[0]?.dataIndex;
                return index === undefined ? "" : data[index]?.month ?? "";
              },
              label: (ctx) =>
                maskNumbers
                  ? ` ${ctx.dataset.label}: ***`
                  : ` ${ctx.dataset.label}: ¥${formatCurrencyCompact((ctx.parsed as { y: number }).y ?? 0)}`,
            },
          },
          legend: {
            position: "bottom",
            labels: {
              padding: 16,
              usePointStyle: true,
              pointStyle: "circle",
              font: { size: 11 },
            },
          },
        },
        scales: {
          x: { grid: { display: false } },
          y: {
            beginAtZero: false,
            grid: { color: "rgba(148, 163, 184, 0.1)" },
            ticks: {
              callback: (value) =>
                maskNumbers ? "***" : "¥" + formatCurrencyCompact(value as number),
            },
          },
        },
      },
    };
  }, [data, maskNumbers]);

  if (data.every((d) => d.totalAssets === 0)) return <EmptyState />;
  return <ChartCanvas config={config} />;
}

// ============================================================
// Bar — 本周两市成交额
// ============================================================

export function MarketTurnoverChart({
  data,
}: {
  data: MarketTurnoverDay[];
}) {
  const config = useMemo<ChartConfiguration>(() => {
    const muted = getThemeColor("--text-muted", "#858b94");
    return {
      type: "bar",
      data: {
        labels: data.map((d) => d.date.slice(5)),
        datasets: [
          {
            label: t("marketTurnover.label.aShare"),
            data: data.map((d) => d.aShareYi),
            // 最新一根（今天 / 最近交易日）加深，历史柱保持低饱和
            backgroundColor: data.map((_, index) =>
              index === data.length - 1
                ? "rgba(110, 168, 239, 0.92)"
                : "rgba(96, 165, 250, 0.45)",
            ),
            hoverBackgroundColor: "rgba(110, 168, 239, 0.85)",
            borderRadius: 4,
            borderSkipped: false,
            maxBarThickness: 36,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: "rgba(15, 23, 42, 0.9)",
            titleColor: "#f8fafc",
            bodyColor: "#e2e8f0",
            borderColor: "rgba(255, 255, 255, 0.1)",
            borderWidth: 1,
            cornerRadius: 8,
            padding: 10,
            callbacks: {
              title: (items) => {
                const index = items[0]?.dataIndex;
                return index === undefined ? "" : (data[index]?.date ?? "");
              },
              label: (ctx) =>
                ` ${t("marketTurnover.label.aShare")}: ${formatTurnoverYi(
                  (ctx.parsed as { y?: number }).y ?? 0,
                )}`,
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: muted, font: { size: 10 } },
          },
          y: {
            beginAtZero: true,
            grid: { color: "rgba(148, 163, 184, 0.1)" },
            ticks: {
              color: muted,
              font: { size: 10 },
              callback: (value) => formatTurnoverYi(Number(value)),
            },
          },
        },
      },
    };
  }, [data]);

  if (data.length === 0) return <EmptyState />;
  return <ChartCanvas config={config} />;
}

export interface PieChartProps {
  snapshot: AssetSnapshot | undefined;
  maskNumbers: boolean;
}

export interface BarChartProps {
  data: MonthlyCashFlowRow[];
  maskNumbers: boolean;
}

export interface TotalAssetsChartProps {
  data: MonthlyTotalAssetsRow[];
  maskNumbers: boolean;
}

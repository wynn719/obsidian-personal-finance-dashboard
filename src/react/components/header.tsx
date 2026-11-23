import { t } from "../../i18n";
import { Icon } from "../icon";
import type { PeriodMode } from "../../period";
import type { DashboardPeriodController } from "../hooks/use-dashboard-period";
import type { HeaderProps, HomeHeaderProps } from "../types";

function PeriodSelect({
  value,
  options,
  ariaLabel,
  onChange,
}: {
  value: string;
  options: string[];
  ariaLabel: string;
  onChange: (value: string) => void;
}) {
  return (
    <span className="finance-period-select-wrapper">
      <select
        className="finance-period-select"
        value={value}
        aria-label={ariaLabel}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
      <span className="finance-period-select-icon" aria-hidden="true">
        <Icon name="chevron-down" />
      </span>
    </span>
  );
}

function PeriodFilter({ period }: { period: DashboardPeriodController }) {
  const modes: Array<{ key: PeriodMode; label: string }> = [
    { key: "month", label: t("period.month") },
    { key: "quarter", label: t("period.quarter") },
    { key: "ytd", label: t("period.ytd") },
    { key: "last6", label: t("period.last6") },
    { key: "custom", label: t("period.custom") },
  ];

  return (
    <div className="finance-period">
      <div
        className="finance-filter-bar finance-period-modes"
        role="group"
        aria-label={t("period.label")}
      >
        {modes.map((mode) => (
          <button
            key={mode.key}
            type="button"
            className={`finance-filter-btn${
              period.selection.mode === mode.key ? " active" : ""
            }`}
            aria-pressed={period.selection.mode === mode.key}
            onClick={() => period.setMode(mode.key)}
          >
            {mode.label}
          </button>
        ))}
      </div>

      <div className="finance-period-picker">
        {period.selection.mode === "month" ? (
          <PeriodSelect
            value={period.month}
            options={period.monthOptions}
            ariaLabel={t("period.monthPicker")}
            onChange={period.setMonth}
          />
        ) : null}

        {period.selection.mode === "quarter" ? (
          <PeriodSelect
            value={period.quarter}
            options={period.quarterOptions}
            ariaLabel={t("period.quarterPicker")}
            onChange={period.setQuarter}
          />
        ) : null}

        {period.selection.mode === "ytd" ? (
          <PeriodSelect
            value={period.year}
            options={period.yearOptions}
            ariaLabel={t("period.yearPicker")}
            onChange={period.setYear}
          />
        ) : null}

        {period.selection.mode === "custom" ? (
          <>
            <input
              type="month"
              className="finance-period-input"
              value={period.customStart}
              aria-label={t("period.from")}
              onChange={(event) =>
                period.setCustomStart(event.target.value)
              }
            />
            <span className="finance-period-range-sep">~</span>
            <input
              type="month"
              className="finance-period-input"
              value={period.customEnd}
              aria-label={t("period.to")}
              onChange={(event) => period.setCustomEnd(event.target.value)}
            />
          </>
        ) : null}
      </div>
    </div>
  );
}

function MaskToggleButton({
  maskNumbers,
  onToggleMask,
}: {
  maskNumbers: boolean;
  onToggleMask: () => void;
}) {
  return (
    <button
      className={`finance-btn${maskNumbers ? " finance-btn-active" : ""}`}
      onClick={onToggleMask}
      aria-label={maskNumbers ? "显示金额" : "隐藏金额"}
      title={maskNumbers ? "显示金额" : "隐藏金额"}
    >
      <Icon name={maskNumbers ? "eye-off" : "eye"} />
      <span className="finance-btn-label">
        {t("dashboard.btn.maskNumbers")}
      </span>
    </button>
  );
}

function ActionButton({
  icon,
  label,
  onClick,
}: {
  icon: string;
  label: string;
  onClick: () => void;
}) {
  // 纯图标按钮（全端一致）：文字由 CSS 在 .finance-header 内隐藏，a11y 靠 aria-label
  return (
    <button
      className="finance-btn"
      onClick={onClick}
      aria-label={label}
      title={label}
    >
      <Icon name={icon} />
      <span className="finance-btn-label">{label}</span>
    </button>
  );
}

export function Header({
  period,
  asOfMonth,
  maskNumbers,
  onToggleMask,
  onAddSnapshot,
  onAddCashFlow,
  onAddDividend,
  onRefresh,
}: HeaderProps) {
  return (
    <div className="finance-header">
      {/* 大屏：模式条 + 情境选择器 + 操作按钮在同一行水平居中 */}
      <div className="finance-header-row">
        <PeriodFilter period={period} />
        <div className="finance-actions">
          <MaskToggleButton
            maskNumbers={maskNumbers}
            onToggleMask={onToggleMask}
          />
          <ActionButton
            icon="bar-chart-3"
            label={t("dashboard.btn.addSnapshot")}
            onClick={onAddSnapshot}
          />
          <ActionButton
            icon="banknote"
            label={t("dashboard.btn.addCashFlow")}
            onClick={onAddCashFlow}
          />
          <ActionButton
            icon="target"
            label={t("dashboard.btn.addDividend")}
            onClick={onAddDividend}
          />
          <ActionButton
            icon="refresh-cw"
            label={t("dashboard.btn.refresh")}
            onClick={onRefresh}
          />
        </div>
      </div>
      <div className="finance-period-caption">
        <Icon name="calendar" />
        <span>{period.rangeLabel}</span>
        <span className="finance-period-caption-sep">·</span>
        <span>
          {asOfMonth
            ? t("period.snapshotAt", { month: asOfMonth })
            : t("period.noSnapshot")}
        </span>
        {period.selection.mode === "custom" &&
        period.customStart > period.customEnd ? (
          <>
            <span className="finance-period-caption-sep">·</span>
            <span className="finance-period-caption-warning">
              {t("period.ordered")}
            </span>
          </>
        ) : null}
      </div>
    </div>
  );
}


/** 主页：不受统计周期影响的时点数据 + 当前持仓，只需要全局操作 */
export function HomeHeader({
  maskNumbers,
  onToggleMask,
  onAddSnapshot,
  onEditHoldings,
  onRefresh,
}: HomeHeaderProps) {
  return (
    <div className="finance-header finance-home-header">
      <div className="finance-header-row finance-home-header-row">
        <div className="finance-actions">
          <MaskToggleButton
            maskNumbers={maskNumbers}
            onToggleMask={onToggleMask}
          />
          <ActionButton
            icon="bar-chart-3"
            label={t("dashboard.btn.addSnapshot")}
            onClick={onAddSnapshot}
          />
          <ActionButton
            icon="pie-chart"
            label={t("dashboard.btn.editHoldings")}
            onClick={onEditHoldings}
          />
          <ActionButton
            icon="refresh-cw"
            label={t("dashboard.btn.refresh")}
            onClick={onRefresh}
          />
        </div>
      </div>
    </div>
  );
}

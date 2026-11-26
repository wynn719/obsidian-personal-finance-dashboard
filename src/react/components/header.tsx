import { t } from "../../i18n";
import { Icon } from "../infra/icon";
import { useLayout } from "../infra/responsive";
import type { PeriodMode } from "../../domain/period";
import type { DashboardPeriodController } from "../hooks/use-dashboard-period";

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

/**
 * 桌面页头操作簇：纯图标按钮（文字由 CSS 隐藏，a11y 靠 aria-label）。
 * 与移动端 FAB 共用同一份 DashboardAction 定义，避免两处顺序 / 文案漂移。
 */
function HeaderActions({ actions }: { actions: DashboardAction[] }) {
  return (
    <div className="finance-actions">
      {actions.map((action) => (
        <button
          key={action.key}
          type="button"
          className={`finance-btn${
            action.active ? " finance-btn-active" : ""
          }`}
          aria-label={action.label}
          aria-pressed={action.toggle ? Boolean(action.active) : undefined}
          title={action.label}
          onClick={action.onSelect}
        >
          <Icon name={action.icon} />
          <span className="finance-btn-label">{action.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Header({ period, asOfMonth, actions }: HeaderProps) {
  const { layout } = useLayout();

  return (
    <div className="finance-header">
      {/* 大屏：模式条 + 情境选择器 + 操作按钮在同一行水平居中 */}
      <div className="finance-header-row">
        <PeriodFilter period={period} />
        {/* 移动端：操作按钮收进右下角 FAB，页头只留周期上下文 */}
        {layout === "mobile" ? null : <HeaderActions actions={actions} />}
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
export function HomeHeader({ actions }: HomeHeaderProps) {
  const { layout } = useLayout();
  // 移动端没有页头：sticky tab 下方直接是卡片，操作入口统一走 FAB
  if (layout === "mobile") return null;

  return (
    <div className="finance-header finance-home-header">
      <div className="finance-header-row finance-home-header-row">
        <HeaderActions actions={actions} />
      </div>
    </div>
  );
}

/**
 * 页头 / FAB 共用的一份操作定义。
 * 桌面页头按数组顺序渲染图标按钮；移动端 FAB 会把它渲染成带文字的快捷操作，
 * 并把 `utility`（金额遮罩）稳定排到菜单末尾。顺序只在这里维护，避免两处漂移。
 */
/**
 * 页头 / FAB 共用的一份操作定义。
 * 桌面页头按数组顺序渲染图标按钮；移动端 FAB 会把它渲染成带文字的快捷操作，
 * 并把 `utility`（金额遮罩）稳定排到菜单末尾。顺序只在这里维护，避免两处漂移。
 */
export interface DashboardAction {
  key: string;
  /** Obsidian 图标名 */
  icon: string;
  /** 同时作为可见文案、title 与 aria-label */
  label: string;
  onSelect: () => void;
  /** 当前是否处于开启态（金额遮罩） */
  active?: boolean;
  /** 开关型动作：桌面 aria-pressed，FAB 用 menuitemcheckbox */
  toggle?: boolean;
  /** 工具型动作：FAB 菜单里排到最后（如隐藏/显示金额） */
  utility?: boolean;
}

export interface HeaderProps {
  /** Page-level statistics period controlling the whole assets tab */
  period: DashboardPeriodController;
  /** Snapshot month used by point-in-time modules; null when none exists */
  asOfMonth: string | null;
  actions: DashboardAction[];
}

/** 主页（当前持仓等不受周期影响的模块）顶部操作栏 */
export interface HomeHeaderProps {
  actions: DashboardAction[];
}

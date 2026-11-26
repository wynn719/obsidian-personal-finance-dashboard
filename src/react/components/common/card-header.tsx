import type { ReactNode } from "react";
import { Icon } from "../../infra/icon";

/**
 * 卡片头部：全端唯一规格（基准 = 红利低波信号卡）。
 *
 * 一行人读序固定：
 *   图标 · 标题 · 药丸 · 说明 ｜ …………………… ｜ 次要信息 · 操作按钮
 *
 * - 所有横向间距取 `--fd-card-head-gap`（图标→标题、标题→药丸、右侧簇内部都是同一个值）
 * - 标题→内容取 `--fd-title-content-gap`
 * - 图标 14px、标题 14px/600、药丸 9px 灰底、按钮 22×22 —— 全部由 CSS 决定，
 *   调用方**不允许**再给这些元素写 font-size / gap / margin。
 *
 * 四类信息各归其位，不要混放：
 *   chips  → 描述标题本身的短标签（数量 / 状态 / 周期）
 *   meta   → 紧跟标题的纯文字口径说明（截至月份 / 当前持仓）
 *   aside  → 靠右的次要数据信息（更新时间 / 最大回撤），与操作按钮同一簇
 *   actions→ 卡片级操作（刷新 / 新建 / 全部 / 筛选分段）
 */
export interface CardHeaderProps {
  /** Obsidian 图标名；省略则不渲染图标（hero 类卡片） */
  icon?: string;
  title: ReactNode;
  chips?: ReactNode;
  meta?: ReactNode;
  aside?: ReactNode;
  actions?: ReactNode;
}

export function CardHeader({
  icon,
  title,
  chips,
  meta,
  aside,
  actions,
}: CardHeaderProps) {
  return (
    <h2 className="finance-card-head">
      <span className="finance-card-head-main">
        {icon ? <Icon name={icon} /> : null}
        <span className="finance-card-head-title">{title}</span>
        {chips}
        {meta ? <span className="finance-section-meta">{meta}</span> : null}
      </span>
      {aside || actions ? (
        <span className="finance-card-head-right">
          {aside ? <span className="finance-quote-time">{aside}</span> : null}
          {actions}
        </span>
      ) : null}
    </h2>
  );
}

/** 标题旁药丸：数量 / 状态 / 周期。live 用于盘中实时（前置红点） */
export function CardChip({
  children,
  live = false,
  title,
}: {
  children: ReactNode;
  live?: boolean;
  title?: string;
}) {
  return (
    <span className="finance-card-chip" title={title}>
      {live ? <span className="finance-card-chip-dot" /> : null}
      {children}
    </span>
  );
}

/**
 * 卡片级分段控件（灰轨道 + 白选中块）：筛选口径切换。
 * 选中态与按钮尺寸由 CSS 统一，调用方不要再自己切 class。
 */
export function CardSegment<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <span className="finance-card-segment">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={option.value === value ? "finance-card-segment-active" : undefined}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </span>
  );
}

/** 卡片级图标按钮（22×22，全端一档）：刷新 / 新建 / 全部 / 编辑 */
export function CardIconButton({
  icon,
  label,
  onClick,
  disabled,
  spinning,
}: {
  icon: string;
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  spinning?: boolean;
}) {
  return (
    <button
      type="button"
      className={`finance-card-btn${spinning ? " finance-btn-spinning" : ""}`}
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
    >
      <Icon name={icon} />
    </button>
  );
}

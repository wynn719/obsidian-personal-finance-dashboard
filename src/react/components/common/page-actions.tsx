import { Icon } from "../../infra/icon";

export type PageActionVariant = "icon" | "primary";

export interface PageActionProps {
  /** Obsidian 图标名 */
  icon: string;
  /** 动作名：图标态的 aria-label / title，主按钮的可见文案 */
  label: string;
  onClick: () => void;
  /**
   * icon    — 次级动作，只显示图标，36×36
   * primary — 本页唯一主操作，图标 + 文案，36 高
   */
  variant?: PageActionVariant;
  /** 破坏性动作（删除）：hover / focus 用负向色，不与普通动作混同 */
  danger?: boolean;
  disabled?: boolean;
  /** 进行中：图标旋转（刷新行情） */
  spinning?: boolean;
}

/**
 * 二级页工具条里的统一动作按钮。
 *
 * 全站只有两种形态：图标态（次级动作）与主按钮（每页最多一个）。
 * 尺寸固定 36px 高，与「返回」按钮同高；图标态永远是 36×36 的方形热区，
 * 不再混用 22px 的表格行内按钮或 26px 的紧凑控件。
 * aria-label 与 title 都取 label，图标态也不靠图标本身表达语义。
 */
export function PageAction({
  icon,
  label,
  onClick,
  variant = "icon",
  danger = false,
  disabled = false,
  spinning = false,
}: PageActionProps) {
  return (
    <button
      type="button"
      className={`finance-page-action finance-page-action-${variant}${
        danger ? " is-danger" : ""
      }${spinning ? " finance-btn-spinning" : ""}`}
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
    >
      <Icon name={icon} />
      {variant === "primary" ? <span>{label}</span> : null}
    </button>
  );
}

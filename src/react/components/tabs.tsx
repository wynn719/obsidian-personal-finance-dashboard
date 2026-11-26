import { t } from "../../i18n";
import { Icon } from "../infra/icon";
import { handleTabListKeyDown, tabDomId, tabPanelDomId } from "../infra/tab-a11y";

/**
 * 页面级 top bar（仅 mobile）。compact / full 的左侧图标栏是另一个组件
 * （SideNav），两者由调用方按 layout 二选一渲染，不再靠 CSS 隐藏。
 *
 * 形态：56px 吸顶栏，每项「32px 图标圆片 + 12px 文字」，图标在左、文字在右；
 * 选中项圆片实心 accent。圆片常驻占位，状态切换只换背景 / 颜色，不产生布局位移。
 *
 * 语义：APG Tabs 模式 —— 只有当前 tab 进入 Tab 顺序（roving tabindex），
 * 左右键 / Home / End 移动并激活；面板由调用方标记 role="tabpanel"。
 * 状态仍由调用方持有：切 tab 时哪些面板保持挂载由 FinanceApp 决定。
 */
export function Tabs({ value, onChange, items, idPrefix }: TabsProps) {
  const selectIndex = (index: number) => {
    const next = items[index];
    if (next) onChange(next.key);
  };

  return (
    <div
      className="finance-tabs"
      role="tablist"
      aria-label={t("tab.navigation")}
      aria-orientation="horizontal"
      onKeyDown={(event) =>
        handleTabListKeyDown(event, "horizontal", selectIndex)
      }
    >
      {items.map((item) => {
        const active = item.key === value;
        const panelId = tabPanelDomId(idPrefix, item.key);
        return (
          <button
            key={item.key}
            id={tabDomId(idPrefix, item.key)}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={active ? panelId : undefined}
            tabIndex={active ? 0 : -1}
            className={`finance-tab${active ? " is-active" : ""}`}
            title={item.label}
            onClick={() => onChange(item.key)}
          >
            <span className="finance-tab-icon" aria-hidden="true">
              {item.icon ? (
                <Icon name={item.icon} />
              ) : (
                <span className="finance-tab-initial">
                  {item.label.substring(0, 1)}
                </span>
              )}
            </span>
            <span className="finance-tab-label">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export interface TabItem {
  key: string;
  label: string;
  icon?: string;
}

export interface TabsProps {
  value: string;
  onChange: (value: string) => void;
  items: TabItem[];
  /** 每个仪表盘实例的唯一前缀，保证多叶子打开时 tab / panel id 不冲突 */
  idPrefix: string;
}

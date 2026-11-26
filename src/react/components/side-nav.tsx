import { t } from "../../i18n";
import { Icon } from "../infra/icon";
import { handleTabListKeyDown, tabDomId, tabPanelDomId } from "../infra/tab-a11y";
import type { TabItem } from "./tabs";

interface SideNavProps {
  value: string;
  onChange: (key: string) => void;
  items: TabItem[];
  /** 每个仪表盘实例的唯一前缀，保证多叶子打开时 tab / panel id 不冲突 */
  idPrefix: string;
}

/**
 * 大屏 / 紧凑左侧导航栏。
 *
 * 由 FinanceApp 在 compact / full 时渲染；mobile 换成吸顶顶栏。
 * 形态：72px 宽、贴住叶子左 / 上 / 下沿；每项「36px 图标块 + 11px 文字」，
 * 整个按钮约 63×56 可点，选中项图标块实心 accent。
 *
 * 语义与 Tabs 一致：APG Tabs 模式，纵向 tablist，上下键 / Home / End
 * 移动并激活；只有当前项进入 Tab 顺序。外层保留 nav landmark。
 */
export function SideNav({ value, onChange, items, idPrefix }: SideNavProps) {
  const selectIndex = (index: number) => {
    const next = items[index];
    if (next) onChange(next.key);
  };

  return (
    <nav className="finance-side-nav" aria-label={t("tab.navigation")}>
      <div
        className="finance-side-nav-list"
        role="tablist"
        aria-label={t("tab.navigation")}
        aria-orientation="vertical"
        onKeyDown={(event) =>
          handleTabListKeyDown(event, "vertical", selectIndex)
        }
      >
        {items.map((item) => {
          const active = item.key === value;
          return (
            <button
              key={item.key}
              id={tabDomId(idPrefix, item.key)}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={
                active ? tabPanelDomId(idPrefix, item.key) : undefined
              }
              tabIndex={active ? 0 : -1}
              className={`finance-side-nav-btn${active ? " is-active" : ""}`}
              title={item.label}
              onClick={() => onChange(item.key)}
            >
              <span className="finance-side-nav-icon" aria-hidden="true">
                {item.icon ? (
                  <Icon name={item.icon} />
                ) : (
                  <span className="finance-side-nav-initial">
                    {item.label.substring(0, 1)}
                  </span>
                )}
              </span>
              <span className="finance-side-nav-label">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

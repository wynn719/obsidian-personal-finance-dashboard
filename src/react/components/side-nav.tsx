import { t } from "../../i18n";
import { Icon } from "../icon";
import type { TabItem } from "../types";

interface SideNavProps {
  value: string;
  onChange: (key: string) => void;
  items: TabItem[];
}

/**
 * 大屏左侧图标导航。
 *
 * 由 FinanceApp 在 compact / full 时渲染；mobile 换成吸顶 top bar。
 * 图标按钮保留 title + aria-label，因此不依赖可见文字也能识别。
 */
export function SideNav({ value, onChange, items }: SideNavProps) {
  return (
    <nav className="finance-side-nav" aria-label={t("tab.navigation")}>
      {items.map((item) => {
        const active = item.key === value;
        return (
          <button
            key={item.key}
            type="button"
            className={`finance-side-nav-btn${active ? " is-active" : ""}`}
            aria-label={item.label}
            aria-current={active ? "page" : undefined}
            title={item.label}
            onClick={() => onChange(item.key)}
          >
            {item.icon ? (
              <Icon name={item.icon} />
            ) : (
              <span className="finance-side-nav-initial">
                {item.label.substring(0, 1)}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}

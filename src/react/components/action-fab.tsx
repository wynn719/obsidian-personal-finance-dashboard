import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { t } from "../../i18n";
import { Icon } from "../infra/icon";
import type { DashboardAction } from "./header";

/**
 * 移动端右下角悬浮操作按钮（speed dial）。
 *
 * 形态：56×56 圆形 FAB；点开向上展开带文字的操作胶囊，scrim 隔离背景。
 * 行为：点击 scrim / 再次点 FAB / Esc / 选择动作 / 切换 tab 都会收起；
 *       打开后焦点进入第一项，方向键循环，焦点离开 FAB 或菜单时自动收起。
 * 定位：直接放在仪表盘 DOM 内（不 portal）。Obsidian 的 .workspace-leaf 是
 *       position: relative + contain: strict，fixed 会以叶子为包含块 —— FAB /
 *       scrim 天然只覆盖当前叶子（分栏时不会跑到别的 pane），并随叶子一起隐藏。
 *       具体 bottom 偏移由 --fd-fab-bottom 控制，避开底部悬浮操作栏。
 */
export function MobileActionFab({ actions }: MobileActionFabProps) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // 主操作在前；遮罩这类工具动作稳定排到最后
  const ordered = [
    ...actions.filter((action) => !action.utility),
    ...actions.filter((action) => action.utility),
  ];

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  };

  useEffect(() => {
    if (!open) return;
    // 让键盘 / 读屏用户直接进入菜单，避免焦点停在触发器上。
    // 长菜单（矮屏）由菜单自身滚动到焦点，不用 preventScroll。
    menuRef.current
      ?.querySelector<HTMLButtonElement>(".finance-fab-item")
      ?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const doc = triggerRef.current?.ownerDocument ?? document;

    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      close();
    };

    // 焦点移出触发器 / 菜单时收起；键盘 Tab 自然离开也会走到这里
    const onFocusIn = (event: globalThis.FocusEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };

    doc.addEventListener("keydown", onKeyDown, true);
    doc.addEventListener("focusin", onFocusIn);
    return () => {
      doc.removeEventListener("keydown", onKeyDown, true);
      doc.removeEventListener("focusin", onFocusIn);
    };
  }, [open]);

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>(
        ".finance-fab-item",
      ) ?? [],
    );
    if (items.length === 0) return;

    const index = items.indexOf(event.target as HTMLButtonElement);
    if (index < 0) return;

    let next: number;
    switch (event.key) {
      case "ArrowDown":
        next = (index + 1) % items.length;
        break;
      case "ArrowUp":
        next = (index - 1 + items.length) % items.length;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = items.length - 1;
        break;
      default:
        return;
    }

    event.preventDefault();
    items[next]?.focus();
  };

  const select = (action: DashboardAction) => {
    close();
    action.onSelect();
  };

  return (
    <>
      {open ? (
        // 纯视觉遮罩：点击关闭；键盘出口由 Esc / 菜单项承担，不进入 tab 顺序
        <div className="finance-fab-scrim" onClick={close} />
      ) : null}

      <button
        ref={triggerRef}
        type="button"
        className={`finance-fab${open ? " is-open" : ""}`}
        aria-label={open ? t("fab.close") : t("fab.open")}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        title={open ? t("fab.close") : t("fab.open")}
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name="plus" />
      </button>

      {open ? (
        <div
          id={menuId}
          ref={menuRef}
          className="finance-fab-menu"
          role="menu"
          aria-label={t("fab.label")}
          onKeyDown={handleMenuKeyDown}
        >
          {ordered.map((action, index) => (
            <button
              key={action.key}
              type="button"
              role={action.toggle ? "menuitemcheckbox" : "menuitem"}
              aria-checked={
                action.toggle ? Boolean(action.active) : undefined
              }
              tabIndex={-1}
              className={`finance-fab-item${
                action.active ? " is-active" : ""
              }`}
              style={{
                // 从最靠近 FAB 的一项开始向上依次出现
                animationDelay: `${(ordered.length - 1 - index) * 30}ms`,
              }}
              onClick={() => select(action)}
            >
              <span className="finance-fab-item-icon" aria-hidden="true">
                <Icon name={action.icon} />
              </span>
              <span className="finance-fab-item-label">{action.label}</span>
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
}

/** 移动端右下角悬浮操作按钮（点开展开快捷操作） */
export interface MobileActionFabProps {
  actions: DashboardAction[];
}

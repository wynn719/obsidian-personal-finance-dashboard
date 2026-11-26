import type { KeyboardEvent } from "react";

/**
 * 页面级导航（三个 tab）的共享可访问性工具。
 *
 * 两个导航组件形态不同（mobile 顶栏 / 桌面侧栏），但都遵循
 * WAI-ARIA APG Tabs 模式：
 * - 唯一 tab 进入 Tab 顺序（roving tabindex），方向键在 tab 间移动；
 * - 移动端横向用左右键，桌面纵向用上下键，Home / End 跳到首尾；
 * - 面板由调用方用 role="tabpanel" + aria-labelledby 标记。
 *
 * 这里只放纯函数 / 事件处理，不持有状态，方便 node 测试直接覆盖索引逻辑。
 */

export type TabOrientation = "horizontal" | "vertical";

/** tab 按钮的 DOM id（与 panel 的 aria-labelledby 同源） */
export function tabDomId(prefix: string, key: string): string {
  return `${prefix}-tab-${key}`;
}

/** tab 面板的 DOM id（与 tab 的 aria-controls 同源） */
export function tabPanelDomId(prefix: string, key: string): string {
  return `${prefix}-panel-${key}`;
}

/**
 * 根据按键与方向返回下一个 tab 索引。
 * 返回 null 表示这个键在当前方向下不处理（交给浏览器 / 页面滚动）。
 */
export function nextTabIndex(
  key: string,
  index: number,
  count: number,
  orientation: TabOrientation,
): number | null {
  if (count <= 0 || index < 0 || index >= count) return null;

  switch (key) {
    case "Home":
      return 0;
    case "End":
      return count - 1;
    case "ArrowRight":
      return orientation === "horizontal" ? (index + 1) % count : null;
    case "ArrowLeft":
      return orientation === "horizontal"
        ? (index - 1 + count) % count
        : null;
    case "ArrowDown":
      return orientation === "vertical" ? (index + 1) % count : null;
    case "ArrowUp":
      return orientation === "vertical"
        ? (index - 1 + count) % count
        : null;
    default:
      return null;
  }
}

/**
 * tablist 的 keydown 处理：移动焦点并自动激活目标 tab。
 *
 * 自动激活适合本仪表盘：切换 tab 的代价主要是重新渲染面板，而不是
 * 打开远程请求；键盘用户按方向键即可看到内容切换，少一次 Enter。
 * 带修饰键的组合留给系统 / 浏览器（不拦截 Cmd/Ctrl/Alt + 方向键）。
 */
export function handleTabListKeyDown(
  event: KeyboardEvent<HTMLElement>,
  orientation: TabOrientation,
  onSelectIndex: (index: number) => void,
): void {
  if (
    event.defaultPrevented ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey
  ) {
    return;
  }

  const target = event.target as HTMLElement | null;
  const current = target?.closest?.('[role="tab"]') as HTMLElement | null;
  if (!current) return;

  const tabs = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]'),
  );
  const index = tabs.indexOf(current);
  if (index < 0) return;

  const next = nextTabIndex(event.key, index, tabs.length, orientation);
  if (next === null) return;

  event.preventDefault();
  tabs[next]?.focus();
  if (next !== index) onSelectIndex(next);
}

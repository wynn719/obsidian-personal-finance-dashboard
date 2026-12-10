import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";

/**
 * 桌面瀑布流容器。
 *
 * 为什么不用 CSS `columns`：原生多列不支持跨栏，而总资产 hero 要占两栏。
 * 也不能用 `grid-template-rows: masonry`（Chromium 未实装）。
 * 因此采用「CSS Grid + 逐项量高写行跨度」：每张卡的真实高度 = 它占用的隐式行数，
 * 行单位 1px（零量化误差），gutter 直接烘进跨度，配合 `dense` 让后续单栏卡
 * 回填上方空洞（等价最短列优先）。
 *
 * 移动端由 CSS 退化为 `display:block`，本组件检测到非 grid 即跳过，像素不受影响。
 */

interface MasonryProps {
  /** 最大列数。实际列数由容器宽度与最小卡宽（460px）推导。 */
  maxCols?: number;
  children: ReactNode;
}

/** 与 styles.css 的 --fd-masonry-gap 必须一致（运行时从这里读，改 token 即可）。 */
const FALLBACK_GAP = 16;
/** 最小可读卡宽：资产配置表 6 列（含「再平衡」文案）需要约 430px 内容宽，
 *  ETF 5 列需要约 420px；加上卡片 padding 后卡宽不得低于 460。 */
const MIN_COL = 460;

export function Masonry({ maxCols = 3, children }: MasonryProps) {
  const ref = useRef<HTMLDivElement>(null);
  const rafRef = useRef(0);
  /** 容器观察器：宽度变化只改列数，合并到下一帧再量。 */
  const boxRoRef = useRef<ResizeObserver | null>(null);
  /** 子项观察器：高度变化要写回行跨度，当场量、当场写，赶在绘制前。 */
  const childRoRef = useRef<ResizeObserver | null>(null);
  const observedRef = useRef<Set<Element>>(new Set());

  const layout = () => {
    const el = ref.current;
    if (!el) return;
    // 移动端容器是 block：不参与网格，直接跳过
    const style = getComputedStyle(el);
    if (style.display !== "grid") return;

    const width = el.clientWidth;
    // 隐藏的 tab 面板宽度为 0：保留上一轮结果，等 RO 再次回调
    if (!width) return;

    const gap =
      Math.round(
        parseFloat(style.getPropertyValue("--fd-masonry-gap")) || FALLBACK_GAP,
      ) || FALLBACK_GAP;
    const cols = Math.max(
      1,
      Math.min(maxCols, Math.floor((width + gap) / (MIN_COL + gap))),
    );

    const template = `repeat(${cols}, minmax(0, 1fr))`;
    if (el.style.gridTemplateColumns !== template) {
      el.style.gridTemplateColumns = template;
    }
    if (el.dataset.cols !== String(cols)) el.dataset.cols = String(cols);

    for (const child of Array.from(el.children) as HTMLElement[]) {
      const height = child.getBoundingClientRect().height;
      // 字体/图表尚未就绪时高度为 0，跳过，等子项 RO 修正
      if (!height) continue;

      // 行跨度 = 卡片高度 + gutter；子项在桌面 margin 归零（见 .finance-masonry > *）
      const span = `span ${Math.ceil(height) + gap}`;
      if (child.style.gridRowEnd !== span) child.style.gridRowEnd = span;

      // 跨栏必须在 JS 里判：1 列网格写 span 2 会生成隐式列，把整页撑坏
      const column = cols >= 2 && child.dataset.span === "2" ? "span 2" : "";
      if (child.style.gridColumn !== column) child.style.gridColumn = column;
    }
  };

  /**
   * 观测对象跟着当前这批子项走。
   *
   * mobile ↔ full 切换时，两张市场信号卡会被 Preact 拆掉重建（mobile 多一层
   * `.finance-market-pair`），旧节点已脱离文档。只观察挂载时那批节点，等于切回
   * 大屏后放弃跟踪：ETF 卡从「≤3%」切到「全部」时行跨度不更新，后面的卡片就会
   * 压在它上面。所以每次提交都按 `el.children` 重新对齐。
   */
  const syncObserved = () => {
    const el = ref.current;
    const ro = childRoRef.current;
    if (!el || !ro) return;
    const current = new Set<Element>(Array.from(el.children));
    for (const node of observedRef.current) {
      if (!current.has(node)) {
        ro.unobserve(node);
        observedRef.current.delete(node);
      }
    }
    for (const node of current) {
      if (observedRef.current.has(node)) continue;
      ro.observe(node);
      observedRef.current.add(node);
    }
  };

  // 容器尺寸变化避开子项回调：改行跨度会让容器本身变高，同一帧里再回调就是
  // ResizeObserver 循环告警，所以容器走 rAF；子项高度变化不能延迟一帧，否则
  // 展开十几行的那一帧会先画成压在下一张卡上。
  const schedule = () => {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(layout);
  };

  // 每次提交后、绘制前同步套版，避免首屏出现未排布的闪动
  useLayoutEffect(() => {
    layout();
    syncObserved();
  });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const boxRo = new ResizeObserver(schedule);
    const childRo = new ResizeObserver(layout);
    boxRoRef.current = boxRo;
    childRoRef.current = childRo;
    boxRo.observe(el);
    syncObserved();
    return () => {
      cancelAnimationFrame(rafRef.current);
      boxRo.disconnect();
      childRo.disconnect();
      boxRoRef.current = null;
      childRoRef.current = null;
      observedRef.current.clear();
    };
    // layout / schedule 只依赖 maxCols，闭包内读的都是实时 DOM，故无需其它依赖
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maxCols]);

  return (
    <div className="finance-masonry" ref={ref}>
      {children}
    </div>
  );
}

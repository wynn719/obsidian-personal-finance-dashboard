import type { ReactNode } from "react";

/**
 * 通用响应式表格组件。
 *
 * 全端同一套渲染：表头 + 数据行 + 可选合计行，不再按布局切换卡片 / 精简列。
 * 窄屏放不下时由外层 `.finance-table-wrapper` 横向滚动，列与列宽和桌面完全一致。
 * - stickyLabel：首列粘性，横向滚动时保留行上下文
 * - actions：操作列粘性右侧
 *
 * 列颜色（涨跌/正负）由各列 cell 内的 <span className="positive/negative"> 自带，
 * 行级 class（如偏差告警）走 rowClassName，合计行走 summaryRow。
 */
export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** 数值列：套 finance-number（等宽数字） */
  numeric?: boolean;
  /** td 额外 class（如 finance-note） */
  className?: string;
}

export interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  /** 行额外 class（如 finance-deviation-warning） */
  rowClassName?: (row: T) => string | undefined;
  /** 操作列（粘性右侧）；不传则无操作列 */
  actions?: (row: T) => ReactNode;
  actionsHeader?: string;
  /** 合计行：渲染于数据行后，自带 finance-total-row */
  summaryRow?: ReactNode;
  /** 首列粘性（标签列）。默认 true */
  stickyLabel?: boolean;
  /** 空状态文案 */
  emptyText?: string;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  rowClassName,
  actions,
  actionsHeader,
  summaryRow,
  stickyLabel = true,
  emptyText,
}: DataTableProps<T>) {
  if (rows.length === 0) {
    return emptyText ? <p className="finance-empty">{emptyText}</p> : null;
  }

  const hasActions = Boolean(actions);
  const tableCls = [
    "finance-table",
    hasActions ? "finance-table-has-actions" : "",
    stickyLabel ? "finance-table-sticky-label" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="finance-table-wrapper">
      <table className={tableCls}>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={c.numeric ? "finance-th-numeric" : undefined}>
                {c.header}
              </th>
            ))}
            {hasActions && <th>{actionsHeader ?? ""}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className={rowClassName?.(row)}>
              {columns.map((c) => {
                const cls = [c.numeric ? "finance-number" : "", c.className ?? ""]
                  .filter(Boolean)
                  .join(" ");
                return (
                  <td key={c.key} className={cls || undefined}>
                    {c.cell(row)}
                  </td>
                );
              })}
              {actions && (
                <td className="finance-table-actions-cell">{actions(row)}</td>
              )}
            </tr>
          ))}
          {summaryRow && <tr className="finance-total-row">{summaryRow}</tr>}
        </tbody>
      </table>
    </div>
  );
}

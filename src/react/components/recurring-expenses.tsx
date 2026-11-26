import { formatCurrencyCompact } from "../../shared/format";
import { t } from "../../i18n";
import { Icon } from "../infra/icon";
import { CardChip, CardHeader, CardIconButton } from "./common/card-header";
import { DataTable, type Column } from "./common/data-table";
import type { RecurringRow, RecurringStatus } from "../../domain/recurring";
import type { RecurringExpense } from "../../domain/models";

/**
 * 经常性支出卡片：列出规则，并按当前统计周期展开每次扣款。
 *
 * 规则本身存在 Misc.md，卡片只读展开结果；金额已经并入资产配置页的
 * 支出合计与月度现金流图（见 FinanceCalculator），这里不重复计算全局指标。
 */
export function RecurringExpensesSection({
  rows,
  periodTotal,
  maskNumbers,
  onAdd,
  onEdit,
  onDelete,
}: RecurringExpenseSectionProps) {
  const mask = (value: string) => (maskNumbers ? "***" : value);

  const statusLabel: Record<RecurringStatus, string> = {
    active: t("recurring.status.active"),
    upcoming: t("recurring.status.upcoming"),
    ended: t("recurring.status.ended"),
  };

  const frequencyLabel = (row: RecurringRow) =>
    row.rule.frequency === "weekly"
      ? t("recurring.frequency.weekly")
      : t("recurring.frequency.monthly");

  const handleDelete = async (id: string) => {
    if (confirm(t("recurring.deleteConfirm"))) {
      await onDelete(id);
    }
  };

  const columns: Column<RecurringRow>[] = [
    {
      key: "name",
      header: t("recurring.col.name"),
      cell: (r) => <span className="finance-recurring-name">{r.rule.name}</span>,
    },
    {
      key: "category",
      header: t("recurring.col.category"),
      cell: (r) => r.rule.category,
    },
    {
      key: "frequency",
      header: t("recurring.col.frequency"),
      cell: (r) => frequencyLabel(r),
    },
    {
      key: "amount",
      header: t("recurring.col.amount"),
      cell: (r) => mask(formatCurrencyCompact(r.rule.amount)),
      numeric: true,
    },
    {
      key: "count",
      header: t("recurring.col.count"),
      cell: (r) => (
        <span
          title={
            r.occurrences.length > 0 ? r.occurrences.join(", ") : undefined
          }
        >
          {t("recurring.countUnit", { count: r.occurrences.length })}
        </span>
      ),
      numeric: true,
    },
    {
      key: "total",
      header: t("recurring.col.total"),
      cell: (r) => (
        <span className={r.periodTotal > 0 ? "negative" : undefined}>
          {mask(formatCurrencyCompact(r.periodTotal))}
        </span>
      ),
      numeric: true,
    },
    {
      key: "next",
      header: t("recurring.col.next"),
      cell: (r) => r.nextDate ?? t("recurring.never"),
    },
    {
      key: "status",
      header: t("recurring.col.status"),
      cell: (r) => (
        <span className="finance-section-meta">{statusLabel[r.status]}</span>
      ),
    },
  ];

  const actions = (r: RecurringRow) => (
    <>
      <button
        className="finance-btn-small"
        onClick={() => onEdit(r.rule)}
        aria-label={`编辑 ${r.rule.name}`}
        title={`编辑 ${r.rule.name}`}
      >
        <Icon name="pencil" />
      </button>
      <button
        className="finance-btn-small"
        onClick={() => handleDelete(r.rule.id)}
        aria-label={`删除 ${r.rule.name}`}
        title={`删除 ${r.rule.name}`}
      >
        <Icon name="trash-2" />
      </button>
    </>
  );

  return (
    <div className="finance-section finance-recurring-section">
      <CardHeader
        icon="repeat"
        title={t("recurring.title")}
        chips={
          rows.length > 0 ? (
            <CardChip>
              {t("recurring.meta.count", { count: rows.length })}
            </CardChip>
          ) : null
        }
        meta={
          rows.length > 0
            ? `${t("recurring.periodTotal")} ${mask(
                formatCurrencyCompact(periodTotal),
              )}`
            : null
        }
        actions={
          <CardIconButton
            icon="plus"
            label={t("recurring.add")}
            onClick={onAdd}
          />
        }
      />
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.rule.id}
        actions={actions}
        actionsHeader={t("recurring.col.actions")}
        emptyText={t("recurring.empty")}
      />
      {rows.length > 0 ? (
        <p className="finance-section-meta finance-recurring-footnote">
          {t("recurring.meta.included")}
        </p>
      ) : null}
    </div>
  );
}

export interface RecurringExpenseSectionProps {
  rows: RecurringRow[];
  /** Sum of the expanded charges inside the selected period */
  periodTotal: number;
  maskNumbers: boolean;
  onAdd: () => void;
  onEdit: (rule: RecurringExpense) => void;
  onDelete: (id: string) => Promise<void>;
}

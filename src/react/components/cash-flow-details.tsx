import { useState } from "react";
import { formatCurrencyCompact } from "../../shared/format";
import { t } from "../../i18n";
import { Icon } from "../infra/icon";
import { CardHeader } from "./common/card-header";
import { DataTable, type Column } from "./common/data-table";
import type { CashFlowRecord } from "../../domain/models";

type Filter = "all" | "income" | "expense";

export function CashFlowDetailsTable({
  records,
  maskNumbers,
  showRecurringHint,
  onEdit,
  onDelete,
}: CashFlowDetailsTableProps) {
  const mask = (v: string) => (maskNumbers ? "***" : v);
  const [filter, setFilter] = useState<Filter>("all");

  const filtered =
    filter === "all" ? records : records.filter((r) => r.type === filter);
  const display = filtered.slice(0, 50);

  const handleDelete = async (id: string) => {
    if (confirm(t("cashFlow.deleteConfirm"))) {
      await onDelete(id);
    }
  };

  const filterLabels: Record<Filter, string> = {
    all: t("cashFlow.filter.all"),
    income: t("cashFlow.filter.income"),
    expense: t("cashFlow.filter.expense"),
  };

  const columns: Column<CashFlowRecord>[] = [
    {
      key: "date",
      header: t("cashFlow.col.date"),
      cell: (r) => r.date.substring(5),
    },
    {
      key: "type",
      header: t("cashFlow.col.type"),
      cell: (r) => (
        <>
          <Icon name={r.type === "income" ? "trending-up" : "trending-down"} />{" "}
          {r.type === "income" ? t("cashFlow.type.income") : t("cashFlow.type.expense")}
        </>
      ),
    },
    { key: "category", header: t("cashFlow.col.category"), cell: (r) => r.category },
    {
      key: "amount",
      header: t("cashFlow.col.amount"),
      cell: (r) => (
        <span className={r.type === "income" ? "positive" : "negative"}>
          {mask(formatCurrencyCompact(r.amount))}
        </span>
      ),
      numeric: true,
    },
    {
      key: "note",
      header: t("cashFlow.col.note"),
      cell: (r) => r.note ?? "",
      className: "finance-note",
    },
  ];

  const actions = (r: CashFlowRecord) => (
    <>
      <button
        className="finance-btn-small"
        onClick={() => onEdit(r)}
        aria-label={`编辑 ${r.date}`}
        title={`编辑 ${r.date}`}
      >
        <Icon name="pencil" />
      </button>
      <button
        className="finance-btn-small"
        onClick={() => handleDelete(r.id)}
        aria-label={`删除 ${r.date}`}
        title={`删除 ${r.date}`}
      >
        <Icon name="trash-2" />
      </button>
    </>
  );

  return (
    <div className="finance-section finance-cashflow-section">
      <CardHeader
        icon="clipboard-list"
        title={t("cashFlow.title")}
        meta={showRecurringHint ? t("cashFlow.excludesRecurring") : null}
      />
      {records.length === 0 ? (
        <p className="finance-empty">{t("cashFlow.empty")}</p>
      ) : (
        <>
          <div className="finance-filter-bar">
            {(Object.keys(filterLabels) as Filter[]).map((f) => (
              <button
                key={f}
                className={`finance-filter-btn${filter === f ? " active" : ""}`}
                onClick={() => setFilter(f)}
              >
                {filterLabels[f]}
              </button>
            ))}
          </div>
          <DataTable
            columns={columns}
            rows={display}
            rowKey={(r) => r.id}
            stickyLabel={false}
            actions={actions}
            actionsHeader={t("cashFlow.col.actions")}
            emptyText={t("cashFlow.empty")}
          />
          {filtered.length > 50 && (
            <p className="finance-pagination-info">
              {t("cashFlow.showingRecords", { count: filtered.length })}
            </p>
          )}
        </>
      )}
    </div>
  );
}

export interface CashFlowDetailsTableProps {
  records: CashFlowRecord[];
  maskNumbers: boolean;
  /** True when recurring rules exist: the table alone is not the full expense picture */
  showRecurringHint?: boolean;
  onEdit: (record: CashFlowRecord) => void;
  onDelete: (id: string) => Promise<void>;
}

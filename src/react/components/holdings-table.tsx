import { formatCurrencyCompact, formatPercent } from "../../shared/format";
import { t } from "../../i18n";
import { Icon } from "../infra/icon";
import { CardHeader } from "./common/card-header";
import { DataTable, type Column } from "./common/data-table";
import type { HoldingValueRow, HoldingsView } from "../../domain/calculator";
import type { StockHolding } from "../../domain/models";

/** Day change percent with sign, e.g. "+1.84%" / "-2.56%" */
function formatChange(pct: number): string {
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(2)}%`;
}

export function HoldingsTable({
  view,
  maskNumbers,
  onEdit,
  onDelete,
  bare = false,
}: HoldingsTableProps) {
  const mask = (v: string) => (maskNumbers ? "***" : v);
  const { rows, total, displayCurrency } = view;

  const handleDelete = async (id: string) => {
    if (confirm(t("holdings.deleteConfirm"))) {
      await onDelete(id);
    }
  };

  const columns: Column<HoldingValueRow>[] = [
    {
      key: "name",
      header: t("holdings.col.name"),
      cell: (row) => (
        <span className="finance-holding-name">
          {row.holding.name}
          <span className="finance-holding-symbol">{row.holding.symbol}</span>
        </span>
      ),
    },
    {
      key: "price",
      header: t("holdings.col.price"),
      cell: (row) =>
        row.holding.price
          ? mask(`${row.holding.price.toFixed(2)} ${row.holding.currency ?? ""}`)
          : "—",
      numeric: true,
    },
    {
      key: "change",
      header: t("holdings.col.change"),
      cell: (row) => {
        if (maskNumbers) return "***";
        const pct = row.holding.priceChangePercent;
        if (pct === undefined || pct === null) return "—";
        return (
          <span className={pct > 0 ? "finance-up" : pct < 0 ? "finance-down" : ""}>
            {formatChange(pct)}
          </span>
        );
      },
      numeric: true,
    },
    {
      key: "amount",
      header: `${t("holdings.col.amount")} (${displayCurrency})`,
      cell: (row) => mask(formatCurrencyCompact(row.value)),
      numeric: true,
    },
    {
      key: "share",
      header: t("holdings.col.share"),
      cell: (row) =>
        row.weight === null ? "—" : mask(formatPercent(row.weight)),
      numeric: true,
    },
  ];

  const actions = (row: HoldingValueRow) => (
    <>
      <button className="finance-btn-small" onClick={() => onEdit(row.holding)}>
        <Icon name="pencil" />
      </button>
      <button
        className="finance-btn-small"
        onClick={() => handleDelete(row.holding.id)}
      >
        <Icon name="trash-2" />
      </button>
    </>
  );

  const summaryRow = (
    <>
      <td>{t("holdings.totalValue")}</td>
      <td></td>
      <td></td>
      <td className="finance-number finance-bold">
        {mask(formatCurrencyCompact(total))}
      </td>
      <td className="finance-number finance-bold">100%</td>
    </>
  );

  return (
    <div className={bare ? "finance-holdings-bare" : "finance-section"}>
      {bare ? null : (
        <CardHeader icon="clipboard-list" title={t("holdings.tableTitle")} />
      )}
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.holding.id}
        stickyLabel={false}
        actions={actions}
        actionsHeader={t("holdings.col.actions")}
        summaryRow={summaryRow}
        emptyText={t("holdings.empty")}
      />
    </div>
  );
}

export interface HoldingsTableProps {
  /** Derived by `FinanceCalculator.getHoldingsView` */
  view: HoldingsView;
  maskNumbers: boolean;
  onEdit: (holding: StockHolding) => void;
  onDelete: (id: string) => Promise<void>;
  /** 弹窗内使用：去掉外层 section 卡片壳（h2/边框） */
  bare?: boolean;
}

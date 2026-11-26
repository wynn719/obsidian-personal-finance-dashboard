import { formatCurrencyCompact } from "../../shared/format";
import { t } from "../../i18n";
import { CardChip, CardHeader } from "./common/card-header";
import { DataTable, type Column } from "./common/data-table";
import type { DividendSummaryRow } from "../../domain/calculator";

export function DividendSummaryTable({
  periodLabel,
  rows,
  grandTotal,
  maskNumbers,
}: DividendSummaryTableProps) {
  const mask = (v: string) => (maskNumbers ? "***" : v);

  const columns: Column<DividendSummaryRow>[] = [
    {
      key: "stockName",
      header: t("dividend.col.stock"),
      cell: (r) => r.stockName,
    },
    {
      key: "amounts",
      header: t("dividend.col.amounts"),
      cell: (r) => mask(r.amounts.map((a) => formatCurrencyCompact(a)).join(" + ")),
      numeric: true,
    },
    {
      key: "total",
      header: t("dividend.col.total"),
      cell: (r) => mask(formatCurrencyCompact(r.total)),
      numeric: true,
      className: "finance-bold",
    },
  ];

  const summaryRow = (
    <>
      <td>{t("dividend.grandTotal")}</td>
      <td></td>
      <td className="finance-number finance-bold">
        {mask(formatCurrencyCompact(grandTotal))}
      </td>
    </>
  );

  return (
    <div className="finance-section finance-dividend-section">
      <CardHeader
        icon="target"
        title={t("dividend.title")}
        chips={<CardChip>{periodLabel}</CardChip>}
      />
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.stockName}
        stickyLabel={false}
        summaryRow={summaryRow}
        emptyText={t("dividend.empty")}
      />
    </div>
  );
}

export interface DividendSummaryTableProps {
  periodLabel: string;
  rows: DividendSummaryRow[];
  grandTotal: number;
  maskNumbers: boolean;
}

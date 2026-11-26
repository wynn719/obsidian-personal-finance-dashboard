import { getLocale, t } from "../../i18n";
import { formatClockTime, formatPercent } from "../../shared/format";
import {
  buildHoldingTrackerRows,
  groupHoldingTrackerRows,
  type HoldingTrackerMarket,
  type HoldingTrackerRow,
} from "../../domain/holdings-tracker";
import { CardChip, CardHeader, CardIconButton } from "./common/card-header";
import { DataTable, type Column } from "./common/data-table";
import { useQuoteRefresh } from "../hooks/use-quote-refresh";
import type { DataStore } from "../../storage/finance-repository";

/**
 * 持仓盈亏："+950.00" / "-12.50"；上万后用「万 / k」压缩，避免窄屏溢出。
 * 币种已经在代码旁标出，这里不重复前缀。
 */
function formatSignedAmount(value: number): string {
  const sign = value > 0 ? "+" : value < 0 ? "-" : "";
  const abs = Math.abs(value);
  if (abs >= 10000) {
    const zh = getLocale() === "zh";
    const unit = zh ? 10000 : 1000;
    const scaled = abs / unit;
    const decimals = zh ? 2 : 1;
    const text = scaled % 1 === 0 ? scaled.toFixed(0) : scaled.toFixed(decimals);
    return `${sign}${text}${zh ? "万" : "k"}`;
  }
  return `${sign}${abs.toFixed(2)}`;
}

/**
 * 持仓股票跟踪（工作台卡片）：
 * 读取 Misc.md 里的持仓 + 最近一次行情，按 A 股 / 港股 / 美股分表展示，
 * 正成本按持有收益率降序，已回本按持仓盈亏排序。现价/摊薄成本都是原币每股价格；
 * 收益率是价格口径，不含分红与手续费。
 * 摊薄成本由持仓表单录入（可为负或 0），刷新行情只改价格相关字段。
 */
export function HoldingTrackerSection({
  store,
  maskNumbers,
  onEditHoldings,
}: HoldingTrackerSectionProps) {
  const rows = buildHoldingTrackerRows(store.getHoldings());
  const groups = groupHoldingTrackerRows(rows);
  const { refreshing, refreshQuotes } = useQuoteRefresh(store);
  const lastUpdated = rows
    .map((r) => r.quoteTime)
    .filter(Boolean)
    .sort()
    .pop();
  const missingCost = rows.some((r) => r.costPrice === undefined);

  // t() 在渲染期求值，保证切换语言后立即生效
  const marketLabels: Record<HoldingTrackerMarket, string> = {
    CN: t("holdingTracker.market.CN"),
    HK: t("holdingTracker.market.HK"),
    US: t("holdingTracker.market.US"),
  };

  const mask = (value: string) => (maskNumbers ? "***" : value);

  const columns: Column<HoldingTrackerRow>[] = [
    {
      key: "name",
      header: t("holdingTracker.col.name"),
      cell: (r) => (
        <span className="finance-holding-name finance-ht-name">
          {r.name}
          <span className="finance-holding-symbol">
            {r.symbol} · {r.currency}
          </span>
        </span>
      ),
    },
    {
      key: "price",
      header: t("holdingTracker.col.price"),
      numeric: true,
      cell: (r) => (r.price !== undefined ? mask(r.price.toFixed(2)) : "—"),
    },
    {
      key: "cost",
      header: t("holdingTracker.col.cost"),
      numeric: true,
      cell: (r) =>
        r.costPrice !== undefined ? mask(r.costPrice.toFixed(2)) : "—",
    },
    {
      key: "return",
      header: t("holdingTracker.col.return"),
      numeric: true,
      className: "finance-ht-return",
      cell: (r) => {
        // 摊薄成本 ≤ 0：收益率无定义，改看「已回本 + 持仓盈亏金额」
        if (r.costRecovered) {
          return (
            <span
              className="finance-ht-recovered-cell"
              title={t("holdingTracker.recoveredTitle")}
            >
              <span className="finance-ht-recovered-badge">
                {t("holdingTracker.recovered")}
              </span>
              {r.holdingPnl !== undefined ? (
                <span
                  className={`finance-ht-pnl ${
                    maskNumbers
                      ? ""
                      : r.holdingPnl > 0
                        ? "finance-up"
                        : r.holdingPnl < 0
                          ? "finance-down"
                          : ""
                  }`}
                >
                  {mask(formatSignedAmount(r.holdingPnl))}
                </span>
              ) : null}
            </span>
          );
        }
        if (maskNumbers) return "***";
        if (r.returnPct === null) return "—";
        return (
          <span
            className={
              r.returnPct > 0
                ? "finance-up"
                : r.returnPct < 0
                  ? "finance-down"
                  : undefined
            }
          >
            {formatPercent(r.returnPct)}
          </span>
        );
      },
    },
  ];

  return (
    <div className="finance-section finance-market-section finance-ht-section">
      <CardHeader
        icon="trending-up"
        title={t("holdingTracker.title")}
        chips={
          rows.length > 0 ? (
            <CardChip>{t("market.count", { count: rows.length })}</CardChip>
          ) : null
        }
        aside={
          lastUpdated
            ? t("market.updatedAt", { time: formatClockTime(lastUpdated) })
            : null
        }
        actions={
          <>
            <CardIconButton
              icon="pencil"
              label={t("dashboard.btn.editHoldings")}
              onClick={onEditHoldings}
            />
            <CardIconButton
              icon="refresh-cw"
              label={t("holdings.btn.refreshQuotes")}
              onClick={refreshQuotes}
              disabled={refreshing}
              spinning={refreshing}
            />
          </>
        }
      />

      {rows.length > 0 ? (
        <p className="finance-card-caption">
          {missingCost
            ? t("holdingTracker.missingCostNote")
            : t("holdingTracker.sortNote")}
        </p>
      ) : null}

      {groups.length === 0 ? (
        <p className="finance-empty">{t("holdingTracker.empty")}</p>
      ) : (
        groups.map((group) => (
          <div className="finance-ht-group" key={group.market}>
            <h3 className="finance-ht-group-head">
              <span>{marketLabels[group.market]}</span>
              <span className="finance-ht-group-count">
                {t("market.count", { count: group.rows.length })}
              </span>
            </h3>
            <DataTable
              columns={columns}
              rows={group.rows}
              rowKey={(r) => r.id}
              stickyLabel={false}
            />
          </div>
        ))
      )}
    </div>
  );
}

export interface HoldingTrackerSectionProps {
  store: DataStore;
  maskNumbers: boolean;
  /** 打开现有持仓管理页，补录 / 修改摊薄成本 */
  onEditHoldings: () => void;
}

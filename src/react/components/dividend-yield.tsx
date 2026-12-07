import { useState } from "react";
import { Notice } from "obsidian";
import { t } from "../../i18n";
import { CardChip, CardHeader, CardIconButton } from "./common/card-header";
import { refreshDividendYields } from "../../use-cases/refresh-market-data";
import { priceAtYield } from "../../services/dividend-yield-service";
import { formatClockTime } from "../../shared/format";
import { DataTable, type Column } from "./common/data-table";
import type { DividendYieldRow } from "../../domain/models";
import type { DataStore } from "../../storage/finance-repository";

/**
 * TTM 股息率表（独立模块）：
 * 10 只 A 股跟踪池，口径与 WorkBuddy 每日股票分析自动化一致
 * （最近一次已实施年报 + 最近一次已实施中期）。
 * 手动刷新，结果缓存于 Misc.md。
 */

/** 高股息线：股息率 ≥ 5% 才标红，与表头说明文案保持一致 */
const DIVIDEND_YIELD_HIGHLIGHT = 5;

export function DividendYieldSection({
  store,
  maskNumbers,
}: DividendYieldSectionProps) {
  const [refreshing, setRefreshing] = useState(false);
  const rows = store.getDividendYields();
  const lastUpdated = rows
    .map((r) => r.updatedAt)
    .filter(Boolean)
    .sort()
    .pop();

  const mask = (v: string) => (maskNumbers ? "***" : v);

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const { saved, failed } = await refreshDividendYields(store);
      if (failed > 0) {
        new Notice(t("market.partialFailed", { count: failed }));
      }
      if (saved === 0) {
        new Notice(t("market.refreshFailed"));
      }
    } catch (e) {
      console.error("Finance Dashboard: dividend yield refresh failed", e);
      new Notice(t("market.refreshFailed"));
    } finally {
      setRefreshing(false);
    }
  };

  const columns: Column<DividendYieldRow>[] = [
    {
      key: "name",
      header: t("dividendYield.col.name"),
      cell: (r) => (
        <span className="finance-holding-name">
          {r.name}
          <span className="finance-holding-symbol">{r.symbol}</span>
          {r.pendingAnnual ? (
            <span
              className="finance-dy-pending"
              title={t("dividendYield.pending", { period: r.pendingAnnual })}
            >
              ⚠
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: "price",
      header: t("dividendYield.col.price"),
      numeric: true,
      cell: (r) => mask(r.price.toFixed(2)),
    },
    {
      key: "targetPrice",
      header: t("dividendYield.col.targetPrice"),
      numeric: true,
      // 目标股息率对应价只由 TTM 决定，不随现价变动
      cell: (r) => {
        const targetPrice = priceAtYield(
          r.ttmPerShare,
          DIVIDEND_YIELD_HIGHLIGHT,
        );
        return mask(targetPrice === null ? "—" : targetPrice.toFixed(2));
      },
    },
    {
      key: "ttm",
      header: t("dividendYield.col.ttm"),
      numeric: true,
      cell: (r) => mask(`¥${r.ttmPerShare.toFixed(4)}`),
    },
    {
      key: "yield",
      header: t("dividendYield.col.yield"),
      numeric: true,
      className: "finance-dy-yield",
      cell: (r) => (
        // 只有够到高股息线才标红：全表标红等于没有层级（设计稿 2026-10-22）
        <span
          className={
            r.yieldPct >= DIVIDEND_YIELD_HIGHLIGHT
              ? "finance-dy-yield-high"
              : undefined
          }
        >
          {r.yieldPct.toFixed(2)}%
        </span>
      ),
    },
  ];

  return (
    <div className="finance-section finance-market-section finance-dy-section">
      <CardHeader
        icon="percent"
        title={t("dividendYield.title")}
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
          <CardIconButton
            icon="refresh-cw"
            label={t("dividendYield.btn.refresh")}
            onClick={handleRefresh}
            disabled={refreshing}
            spinning={refreshing}
          />
        }
      />

      {rows.length > 0 ? (
        <p className="finance-card-caption">{t("dividendYield.sortNote")}</p>
      ) : null}

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.symbol}
        stickyLabel={false}
        emptyText={t("dividendYield.empty")}
      />
    </div>
  );
}

export interface DividendYieldSectionProps {
  store: DataStore;
  maskNumbers: boolean;
}

import { useState } from "react";
import { Notice } from "obsidian";
import { Icon } from "../infra/icon";
import { useLayout } from "../infra/responsive";
import { t } from "../../i18n";
import { CardChip, CardHeader, CardIconButton, CardSegment } from "./common/card-header";
import { ETF_PREMIUM_THRESHOLD } from "../../services/etf-premium-service";
import { refreshEtfPremiums } from "../../use-cases/refresh-market-data";
import { formatClockTime } from "../../shared/format";
import { DataTable, type Column } from "./common/data-table";
import type { EtfPremiumRow } from "../../domain/models";
import type { DataStore } from "../../storage/finance-repository";

/** 溢价率带符号格式化："+15.50%" / "-0.16%" */
function formatSignedPct(v: number): string {
  return `${v > 0 ? "+" : ""}${v.toFixed(2)}%`;
}

/**
 * 纳指/标普 ETF 低溢价监控（独立模块）：
 * 16 只场内 QDII ETF，默认只看溢价率 ≤ 3% 的标的；桌面 / compact 可切换全部，
 * 移动端双栏卡只显示低溢价摘要。手动刷新，结果缓存于 Misc.md。
 */
export function EtfPremiumSection({ store }: EtfPremiumSectionProps) {
  const [refreshing, setRefreshing] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const { layout } = useLayout();
  // 移动端双栏卡只保留低溢价摘要；完整表格和「低/全部」切换留给桌面 / compact
  const compact = layout === "mobile";
  const rows = store.getEtfPremiums();
  const lowRows = rows.filter((r) => r.premium <= ETF_PREMIUM_THRESHOLD);
  const visible = compact ? lowRows : showAll ? rows : lowRows;
  const lowest = rows.length > 0 ? rows[0] : undefined; // 已按溢价率升序

  const lastUpdated = rows
    .map((r) => r.updatedAt)
    .filter(Boolean)
    .sort()
    .pop();

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await refreshEtfPremiums(store);
    } catch (e) {
      console.error("Finance Dashboard: ETF premium refresh failed", e);
      new Notice(t("market.refreshFailed"));
    } finally {
      setRefreshing(false);
    }
  };

  const columns: Column<EtfPremiumRow>[] = [
    {
      key: "name",
      header: t("etfPremium.col.name"),
      cell: (r) => (
        <span className="finance-holding-name">
          {r.name}
          <span className="finance-holding-symbol">{r.code}</span>
        </span>
      ),
    },
    {
      key: "price",
      header: t("etfPremium.col.price"),
      numeric: true,
      cell: (r) => r.price.toFixed(3),
    },
    {
      key: "premium",
      header: t("etfPremium.col.premium"),
      numeric: true,
      className: "finance-bold",
      cell: (r) => (
        <span
          className={
            r.premium <= ETF_PREMIUM_THRESHOLD ? "finance-etf-ok" : undefined
          }
        >
          {formatSignedPct(r.premium)}
        </span>
      ),
    },
    {
      key: "fee",
      header: t("etfPremium.col.fee"),
      numeric: true,
      cell: (r) => `${r.fee.toFixed(2)}%`,
    },
    {
      key: "scale",
      header: t("etfPremium.col.scale"),
      numeric: true,
      cell: (r) => r.scale.toFixed(2),
    },
  ];

  // 没有低溢价标的 ≠ 没有数据：用警示条把结论和最低值讲清楚，
  // 而不是丢一段灰字在空白卡里；要逐只看走标题右侧的「全部」筛选。
  const lowestName = lowest?.name ?? "";
  const lowestPct = lowest ? lowest.premium.toFixed(2) : "0.00";
  const alertBody = t("etfPremium.noneLow.body", {
    name: lowestName,
    pct: lowestPct,
  });
  const lowestText = t("etfPremium.noneLow.lowest", {
    name: lowestName,
    pct: lowestPct,
  });
  const alertNode = (
    <div className="finance-etf-alert" title={alertBody}>
      <div className="finance-etf-alert-head">
        <Icon name="alert-triangle" />
        <span>
          {t("etfPremium.noneLow.title", {
            count: rows.length,
            threshold: ETF_PREMIUM_THRESHOLD,
          })}
        </span>
      </div>
      {compact ? (
        <p className="finance-etf-alert-lowest" title={lowestText}>
          {lowestText}
        </p>
      ) : (
        <p className="finance-etf-alert-body">{alertBody}</p>
      )}
    </div>
  );

  return (
    <div className="finance-section finance-market-section finance-etf-section">
      <CardHeader
        icon="scale"
        title={t("etfPremium.title")}
        chips={
          rows.length > 0 ? (
            <CardChip>{t("market.count", { count: rows.length })}</CardChip>
          ) : null
        }
        aside={lastUpdated ? t("market.updatedAt", { time: formatClockTime(lastUpdated) }) : null}
        actions={
          <>
            {rows.length > 0 ? (
              <CardSegment
                value={showAll ? "all" : "low"}
                onChange={(v) => setShowAll(v === "all")}
                options={[
                  { value: "low", label: t("etfPremium.filter.low") },
                  { value: "all", label: t("etfPremium.filter.all") },
                ]}
              />
            ) : null}
            <CardIconButton
              icon="refresh-cw"
              label={t("etfPremium.btn.refresh")}
              onClick={handleRefresh}
              disabled={refreshing}
              spinning={refreshing}
            />
          </>
        }
      />

      {compact ? (
        visible.length > 0 ? (
          <ul className="finance-etf-compact">
            {visible.map((r) => (
              <li key={r.code} className="finance-etf-compact-row">
                <span className="finance-etf-compact-name" title={r.name}>
                  {r.name}
                </span>
                <span
                  className={
                    r.premium <= ETF_PREMIUM_THRESHOLD
                      ? "finance-etf-ok finance-etf-compact-pct"
                      : "finance-etf-compact-pct"
                  }
                >
                  {formatSignedPct(r.premium)}
                </span>
              </li>
            ))}
          </ul>
        ) : rows.length === 0 ? (
          <p className="finance-empty">{t("etfPremium.empty")}</p>
        ) : (
          alertNode
        )
      ) : visible.length > 0 ? (
        <DataTable
          columns={columns}
          rows={visible}
          rowKey={(r) => r.code}
          stickyLabel={false}
        />
      ) : rows.length === 0 ? (
        <p className="finance-empty">{t("etfPremium.empty")}</p>
      ) : (
        alertNode
      )}
    </div>
  );
}

export interface EtfPremiumSectionProps {
  store: DataStore;
}

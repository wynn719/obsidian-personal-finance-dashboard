import type { DataStore } from "../storage/finance-repository";
import type { MarketTurnoverSnapshot } from "../domain/models";
import { fetchIndexSignal } from "../services/index-signal-service";
import { fetchDividendYields } from "../services/dividend-yield-service";
import { fetchEtfPremiums } from "../services/etf-premium-service";
import { fetchMarketTurnover } from "../services/market-turnover-service";
import { fetchQuotes } from "../services/quote-service";

/**
 * 五项远程数据的统一拉取入口。
 *
 * 打开仪表盘视图时会把它们各拉一遍（见 FinanceApp 的 useEffect），
 * 卡片标题右侧的刷新按钮也复用这里的实现——避免「自动」和「手动」
 * 两套逻辑各自漂移。
 *
 * 两市成交卡只自动拉一次（`turnoverAttempted`），之后必须手动刷新；
 * 其余四项仍沿用 5 分钟去重。每项都是 fetch + 写回 store；写回走
 * store 的序列化，所以这里刻意**串行**执行，避免同时写 Misc.md 互相覆盖。
 */

/** 自动拉取的最小间隔：5 分钟内重复打开视图不重复请求 */
export const AUTO_REFRESH_MIN_INTERVAL = 5 * 60 * 1000;

let lastRunAt = 0;
let running: Promise<void> | null = null;

/**
 * 年线策略信号。
 * `forceHistory` 只在手动刷新时打开：官网日线本来 T+1，缓存 10 分钟足够；
 * 实时价每次都会重新拉，所以两次刷新之间拿到的一定是当下这个时点的价格。
 */
export async function refreshIndexSignal(
  store: DataStore,
  options: { forceHistory?: boolean } = {},
): Promise<void> {
  const signal = await fetchIndexSignal(options);
  await store.updateIndexSignal(signal);
}

/** TTM 股息率；返回本次成功条数与失败代码，供调用方决定要不要提示 */
export async function refreshDividendYields(
  store: DataStore,
): Promise<{ saved: number; failed: number }> {
  const { rows, failed } = await fetchDividendYields();
  if (rows.length > 0) {
    await store.updateDividendYields(rows);
  }
  return { saved: rows.length, failed: failed.length };
}

/** ETF 溢价 */
export async function refreshEtfPremiums(store: DataStore): Promise<number> {
  const rows = await fetchEtfPremiums();
  await store.updateEtfPremiums(rows);
  return rows.length;
}

/** 持仓行情（价格 / 涨跌幅 / 汇率 / 名称） */
export async function refreshHoldingQuotes(
  store: DataStore,
): Promise<{ updated: number; total: number }> {
  const holdings = store.getHoldings().filter((h) => h.symbol);
  if (holdings.length === 0) return { updated: 0, total: 0 };

  const { quotes } = await fetchQuotes(holdings);
  const updates = holdings
    .filter((h) => h.symbol && quotes.has(h.symbol))
    .map((h) => {
      const q = quotes.get(h.symbol!)!;
      return {
        id: h.id,
        name: q.name,
        price: q.price,
        changePercent: q.changePercent,
        currency: q.currency,
        fxRate: q.fxRate,
      };
    });

  if (updates.length > 0) {
    await store.updateHoldingQuotes(updates);
  }
  return { updated: updates.length, total: holdings.length };
}

/**
 * 两市成交额 / 恒生科技成交额。
 *
 * 并发点击时共用同一个 in-flight promise；首次调用（无论自动还是手动）
 * 会把 `turnoverAttempted` 置位，避免自动步骤在手动刷新后又拉一遍。
 * 手动刷新本身不检查这个标记，所以失败后仍可重试。
 */
let turnoverAttempted = false;
let turnoverRunning: Promise<MarketTurnoverSnapshot> | null = null;

export async function refreshMarketTurnover(
  store: DataStore,
): Promise<MarketTurnoverSnapshot> {
  turnoverAttempted = true;
  if (turnoverRunning) return turnoverRunning;

  turnoverRunning = (async () => {
    const snapshot = await fetchMarketTurnover();
    await store.updateMarketTurnover(snapshot);
    return snapshot;
  })().finally(() => {
    turnoverRunning = null;
  });

  return turnoverRunning;
}

/** 打开仪表盘时只尝试一次；失败后交给卡片的刷新按钮 */
async function autoRefreshMarketTurnover(store: DataStore): Promise<void> {
  if (turnoverAttempted) return;
  await refreshMarketTurnover(store);
}

/**
 * 打开视图时调用：把五项远程数据各拉一遍。
 * 单项失败只记日志，不影响其它项——页面上仍显示上次缓存的值。
 */
export async function autoRefreshAll(
  store: DataStore,
  minIntervalMs: number = AUTO_REFRESH_MIN_INTERVAL,
): Promise<void> {
  if (running) return running;
  if (minIntervalMs > 0 && Date.now() - lastRunAt < minIntervalMs) return;

  running = (async () => {
    const steps: Array<[string, () => Promise<unknown>]> = [
      ["index signal", () => refreshIndexSignal(store)],
      ["dividend yields", () => refreshDividendYields(store)],
      ["etf premiums", () => refreshEtfPremiums(store)],
      ["holding quotes", () => refreshHoldingQuotes(store)],
      ["market turnover", () => autoRefreshMarketTurnover(store)],
    ];

    for (const [label, run] of steps) {
      try {
        await run();
      } catch (e) {
        console.error(`Finance Dashboard: auto refresh ${label} failed`, e);
      }
    }
    lastRunAt = Date.now();
  })().finally(() => {
    running = null;
  });

  return running;
}

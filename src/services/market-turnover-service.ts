import { requestUrl } from "obsidian";
import type {
  MarketTurnoverDay,
  MarketTurnoverSnapshot,
  TurnoverCompareBasis,
} from "../domain/models";
import { fetchTextWithRetry } from "../net/http";
import { roundAmount } from "../shared/money";

/**
 * A-share two-market / Hang Seng TECH turnover monitor.
 *
 * Two Tencent endpoints (same host family as the existing quote service):
 *   - `qt.gtimg.cn` quote, GBK. Field [37] is the cumulative turnover in 万元
 *     for an index. `sh000001` + `sz399001` is 沪市 + 深市 total; `hkHSTECH`
 *     is 恒生科技成交额 in 万港元. Dividing by 10,000 gives 亿元 / 亿港元.
 *   - `web.ifzq.gtimg.cn/appstock/app/day/query` returns the last 5 trading
 *     days of minute bars. Each bar is
 *     "HHmm price cumulativeVolume cumulativeAmount(元)", i.e. the amount is
 *     already cumulative — no summing needed. The last bar of a day matches
 *     the quote's total exactly, which makes it safe for the same-clock-time
 *     comparison and the current week's chart.
 *
 * Using Tencent for both current and history keeps the card working when
 * East Money's push2his endpoint throttles a user's IP; history failure still
 * degrades to current values only.
 */

const QUOTE_URL = "https://qt.gtimg.cn/q=sh000001,sz399001,hkHSTECH";
const DAY_QUERY_API =
  "https://web.ifzq.gtimg.cn/appstock/app/day/query?code=";
const SHANGHAI_CODE = "sh000001";
const SHENZHEN_CODE = "sz399001";

export interface TurnoverQuote {
  /** Combined SSE + SZSE cumulative turnover, 亿元 */
  aShareYi?: number;
  /** Latest A-share trading day, "YYYY-MM-DD" */
  tradeDate?: string;
  /** Hang Seng TECH cumulative turnover, 亿港元 */
  hsTechYi?: number;
}

export interface TurnoverTrendPoint {
  /** "YYYY-MM-DD" (Beijing time) */
  date: string;
  /** "HH:mm" (Beijing time) */
  time: string;
  /** Cumulative amount at that minute, 亿元 */
  amountYi: number;
}

export interface ComputeTurnoverInput {
  quote: TurnoverQuote | null;
  /** Shanghai Composite minute series (empty when the request failed) */
  shTrends: TurnoverTrendPoint[];
  /** Shenzhen Component minute series (empty when the request failed) */
  szTrends: TurnoverTrendPoint[];
  /** Beijing-time "today", injected for deterministic tests */
  today: string;
  /** Current instant, used for the live flag and updatedAt */
  now: Date;
}

/**
 * Parse the batched Tencent quote payload.
 *
 * Only the total-turnover field matters here. Field [37] is 万元; a missing
 * or non-positive value is treated as "no quote" rather than zero. The A-share
 * total is only produced when both indices are present — showing half of the
 * two-market total would be worse than showing nothing.
 */
export function parseTurnoverQuotes(text: string): TurnoverQuote | null {
  const byCode = new Map<
    string,
    { amountWan: number; tradeDate?: string }
  >();

  const lineRe = /v_([a-zA-Z0-9]+)="([^"]*)"/g;
  let match: RegExpExecArray | null;
  while ((match = lineRe.exec(text)) !== null) {
    const code = match[1];
    if (
      code !== SHANGHAI_CODE &&
      code !== SHENZHEN_CODE &&
      code !== "hkHSTECH"
    ) {
      continue;
    }

    const fields = match[2].split("~");
    if (fields.length <= 37) continue;

    const amountWan = parseFloat(fields[37]);
    if (!Number.isFinite(amountWan) || amountWan <= 0) continue;

    byCode.set(code, {
      amountWan,
      tradeDate: parseTencentTradeDate(fields[30] ?? ""),
    });
  }

  const sh = byCode.get(SHANGHAI_CODE);
  const sz = byCode.get(SHENZHEN_CODE);
  const hsTech = byCode.get("hkHSTECH");

  const result: TurnoverQuote = {};
  if (sh && sz) {
    result.aShareYi = roundAmount((sh.amountWan + sz.amountWan) / 10000);
    result.tradeDate = sh.tradeDate ?? sz.tradeDate ?? hsTech?.tradeDate;
  } else {
    result.tradeDate = hsTech?.tradeDate ?? sh?.tradeDate ?? sz?.tradeDate;
  }
  if (hsTech) {
    result.hsTechYi = roundAmount(hsTech.amountWan / 10000);
  }

  return result.aShareYi !== undefined || result.hsTechYi !== undefined
    ? result
    : null;
}

/**
 * Parse a Tencent `day/query` payload for one index into cumulative amount
 * points. Response shape:
 *   { data: { sh000001: { data: [ { date: "20261202", data: ["0930 …"] } ] } } }
 * Each bar is "HHmm price cumulativeVolume cumulativeAmount(元)".
 */
export function parseTurnoverTrends(
  payload: unknown,
  code: string = SHANGHAI_CODE,
): TurnoverTrendPoint[] {
  const days = (
    payload as
      | {
          data?: Record<string, { data?: unknown } | undefined> | null;
        }
      | null
  )?.data?.[code]?.data;
  if (!Array.isArray(days)) return [];

  const points: TurnoverTrendPoint[] = [];
  for (const day of days) {
    const date = formatCompactDate(
      (day as { date?: unknown } | null)?.date,
    );
    const bars = (day as { data?: unknown } | null)?.data;
    if (!date || !Array.isArray(bars)) continue;

    for (const bar of bars) {
      if (typeof bar !== "string") continue;
      const fields = bar.trim().split(/\s+/);
      if (fields.length < 4) continue;

      const time = formatCompactTime(fields[0]);
      if (!time) continue;

      const amount = Number(fields[3]);
      if (!Number.isFinite(amount) || amount < 0) continue;

      points.push({ date, time, amountYi: amount / 1e8 });
    }
  }

  return points.sort(
    (a, b) =>
      a.date.localeCompare(b.date) || a.time.localeCompare(b.time),
  );
}

/**
 * Merge the two cumulative index series by date + clock time.
 *
 * Carries the last known amount forward when one index lacks a minute, so a
 * missing row never makes the two-market total look like it halved.
 */
export function combineTrendSeries(
  sh: TurnoverTrendPoint[],
  sz: TurnoverTrendPoint[],
): TurnoverTrendPoint[] {
  const shByMinute = new Map<string, number>();
  const szByMinute = new Map<string, number>();
  const keys = new Set<string>();

  for (const point of sh) {
    const key = `${point.date} ${point.time}`;
    shByMinute.set(key, point.amountYi);
    keys.add(key);
  }
  for (const point of sz) {
    const key = `${point.date} ${point.time}`;
    szByMinute.set(key, point.amountYi);
    keys.add(key);
  }

  const points: TurnoverTrendPoint[] = [];
  let currentDate = "";
  let lastSh = 0;
  let lastSz = 0;
  for (const key of [...keys].sort()) {
    const [date, time] = key.split(" ");
    if (date !== currentDate) {
      currentDate = date;
      lastSh = 0;
      lastSz = 0;
    }
    if (shByMinute.has(key)) lastSh = shByMinute.get(key)!;
    if (szByMinute.has(key)) lastSz = szByMinute.get(key)!;
    points.push({ date, time, amountYi: lastSh + lastSz });
  }
  return points;
}

/** Monday of the ISO week containing `date`; "YYYY-MM-DD" in, same out. */
export function startOfWeek(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return date;
  const offset = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - offset);
  return d.toISOString().slice(0, 10);
}

/**
 * Build the cache snapshot from the quote and the two history series.
 *
 * Comparison rule:
 *   - While the A-share session is open and today's minute series exists,
 *     compare against the previous session's cumulative amount at the same
 *     clock cutoff ("same-time").
 *   - After the close / when only a completed session exists, compare the
 *     full-day totals ("full-day").
 *
 * Both history series are required; a single series would understate the
 * two-market total, so partial history is discarded (the current quote is
 * still published).
 */
export function computeTurnoverSnapshot(
  input: ComputeTurnoverInput,
): MarketTurnoverSnapshot | null {
  const { quote, now, today } = input;
  const hasHistory =
    input.shTrends.length > 0 && input.szTrends.length > 0;
  const series = hasHistory
    ? combineTrendSeries(input.shTrends, input.szTrends)
    : [];

  // Cumulative amount → the last row of each day is the daily total.
  const daily = new Map<string, number>();
  for (const point of series) {
    daily.set(point.date, point.amountYi);
  }

  const quoteDate = quote?.tradeDate;
  const quoteAmount = quote?.aShareYi;
  const latestTrendDate =
    series.length > 0 ? series[series.length - 1].date : undefined;

  let tradeDate = quoteDate ?? latestTrendDate ?? today;
  // A quote from an older session must never win over a newer trend date.
  if (quoteDate && latestTrendDate && quoteDate < latestTrendDate) {
    tradeDate = latestTrendDate;
  }

  let currentAmount: number | undefined;
  if (quoteAmount !== undefined && quoteDate === tradeDate) {
    currentAmount = quoteAmount;
  } else if (daily.has(tradeDate)) {
    currentAmount = daily.get(tradeDate);
  } else {
    currentAmount = quoteAmount;
  }
  if (!currentAmount || currentAmount <= 0) return null;
  currentAmount = roundAmount(currentAmount);

  const todayPoints = series.filter((point) => point.date === tradeDate);
  const cutoffTime =
    todayPoints.length > 0
      ? todayPoints[todayPoints.length - 1].time
      : "15:00";
  const prevDate = [...daily.keys()]
    .filter((date) => date < tradeDate)
    .sort()
    .pop();

  const clock = shanghaiClock(now);
  const activeSession =
    tradeDate === today && clock >= "09:30" && clock < "15:00";

  const compareBasis: TurnoverCompareBasis =
    activeSession &&
    cutoffTime >= "09:30" &&
    cutoffTime < "15:00" &&
    Boolean(prevDate)
      ? "same-time"
      : "full-day";

  let prevAmount: number | undefined;
  if (prevDate) {
    if (compareBasis === "same-time") {
      // Cumulative series: the last bar at or before the cutoff is the
      // previous session's amount up to the same clock time.
      const prevPoints = series.filter(
        (point) =>
          point.date === prevDate && point.time <= cutoffTime,
      );
      prevAmount = prevPoints[prevPoints.length - 1]?.amountYi;
    } else {
      prevAmount = daily.get(prevDate);
    }
  }

  const changePct =
    prevAmount !== undefined && prevAmount > 0
      ? roundAmount((currentAmount / prevAmount - 1) * 100)
      : undefined;

  // The chart shows the current Beijing-time week, Monday through the latest
  // session. Monday pre-open (tradeDate in the previous week) yields no bars.
  const weekStart = startOfWeek(today);
  const weekAmounts = new Map<string, number>();
  for (const [date, amount] of daily) {
    if (date >= weekStart && date <= tradeDate) {
      weekAmounts.set(date, amount);
    }
  }
  // Prefer the fresh quote for today's bar; append it when history lags.
  if (quoteAmount !== undefined && quoteDate === tradeDate) {
    if (weekAmounts.size > 0) weekAmounts.set(tradeDate, currentAmount);
  }
  const week: MarketTurnoverDay[] = [...weekAmounts.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, amount]) => ({
      date,
      aShareYi: roundAmount(amount),
    }));

  return {
    tradeDate,
    aShareYi: currentAmount,
    ...(prevAmount !== undefined && prevAmount > 0
      ? { prevAShareYi: roundAmount(prevAmount) }
      : {}),
    ...(changePct !== undefined ? { aShareChangePct: changePct } : {}),
    compareBasis,
    ...(quote?.hsTechYi !== undefined
      ? { hsTechYi: roundAmount(quote.hsTechYi) }
      : {}),
    week,
    updatedAt: now.toISOString(),
    live: activeSession,
  };
}

/** Fetch the live quote + both daily/minute history series in parallel. */
export async function fetchMarketTurnover(
  now: Date = new Date(),
): Promise<MarketTurnoverSnapshot> {
  const [quoteText, shPayload, szPayload] = await Promise.all([
    fetchTextWithRetry(QUOTE_URL),
    fetchDayPayload(SHANGHAI_CODE),
    fetchDayPayload(SHENZHEN_CODE),
  ]);

  const quote = quoteText ? parseTurnoverQuotes(quoteText) : null;
  const shTrends = shPayload
    ? parseTurnoverTrends(shPayload, SHANGHAI_CODE)
    : [];
  const szTrends = szPayload
    ? parseTurnoverTrends(szPayload, SHENZHEN_CODE)
    : [];
  const { date: today } = shanghaiNow(now);

  const snapshot = computeTurnoverSnapshot({
    quote,
    shTrends,
    szTrends,
    today,
    now,
  });
  if (!snapshot) {
    throw new Error("market turnover unavailable");
  }
  return snapshot;
}

async function fetchDayPayload(code: string): Promise<unknown | null> {
  try {
    const res = await requestUrl({
      url: `${DAY_QUERY_API}${code}`,
      headers: { Referer: "https://gu.qq.com/" },
    });
    if (res.status !== 200) {
      console.warn(
        `Finance Dashboard: turnover history ${code} status ${res.status}`,
      );
      return null;
    }
    // Tencent serves JSON with `content-type: text/html`, so `res.json` is
    // not reliable; parse the text body first and keep `res.json` as fallback.
    try {
      return JSON.parse(res.text);
    } catch {
      return res.json ?? null;
    }
  } catch (e) {
    // No retry: current values still work, and the next manual refresh retries.
    console.warn(`Finance Dashboard: turnover history ${code} failed`, e);
    return null;
  }
}

/** "20261202" → "2026-12-02" */
function formatCompactDate(raw: unknown): string | undefined {
  const compact = String(raw ?? "").trim();
  if (!/^20\d{6}$/.test(compact)) return undefined;
  return `${compact.slice(0, 4)}-${compact.slice(4, 6)}-${compact.slice(6, 8)}`;
}

/** "0930" → "09:30" */
function formatCompactTime(raw: unknown): string | undefined {
  const compact = String(raw ?? "").trim();
  if (!/^\d{4}$/.test(compact)) return undefined;
  return `${compact.slice(0, 2)}:${compact.slice(2)}`;
}

/** "20261202151800" / "2026/12/02 15:19:24" → "2026-12-02" */
function parseTencentTradeDate(raw: string): string | undefined {
  const compact = raw.replace(/\D/g, "").slice(0, 8);
  if (!/^20\d{6}$/.test(compact)) return undefined;
  return `${compact.slice(0, 4)}-${compact.slice(4, 6)}-${compact.slice(6, 8)}`;
}

/**
 * Beijing date + clock for a given instant. A-share sessions are fixed UTC+8
 * (no DST), so `Asia/Shanghai` is the only correct zone regardless of the
 * laptop's timezone.
 */
const SHANGHAI_PARTS = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function shanghaiNow(now: Date): { date: string; time: string } {
  try {
    const parts = SHANGHAI_PARTS.formatToParts(now);
    const get = (type: string) =>
      parts.find((part) => part.type === type)?.value ?? "";
    return {
      date: `${get("year")}-${get("month")}-${get("day")}`,
      time: `${get("hour")}:${get("minute")}`,
    };
  } catch {
    // Very old runtimes without Intl: fixed UTC+8 fallback.
    const utc8 = new Date(now.getTime() + 8 * 3600 * 1000);
    const pad = (value: number) => String(value).padStart(2, "0");
    return {
      date: `${utc8.getUTCFullYear()}-${pad(utc8.getUTCMonth() + 1)}-${pad(
        utc8.getUTCDate(),
      )}`,
      time: `${pad(utc8.getUTCHours())}:${pad(utc8.getUTCMinutes())}`,
    };
  }
}

function shanghaiClock(now: Date): string {
  return shanghaiNow(now).time;
}

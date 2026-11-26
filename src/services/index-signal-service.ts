import { requestUrl } from "obsidian";
import type { IndexSignal, IndexSignalZone } from "../domain/models";
import { roundAmount } from "../shared/money";

/**
 * 中证红利低波动100（930955）年线策略信号服务。
 *
 * 两条数据源拼出「一条完整的日线序列」：
 *   - 日线：中证指数公司官网 index-perf 接口（一手、权威，但只发 T+1，
 *     盘中看不到当天这根 K 线，所以单用它永远慢一天）。
 *   - 实时：东方财富 push2 快照（盘中每几秒更新），用来补上「今天」；
 *     东财对同一 IP 的频控很紧，被掐时改走雪球快照（CSI930955）兜底。
 *
 * 策略口径（与 WorkBuddy 每日自动化一致）：
 *   - MA250 = 最近 250 个交易日收盘均值
 *   - dev = 最新收盘 / MA250 − 1
 *   - dev < 0 → 买入区；0 ≤ dev < +3% → 持有区；
 *     +3% ≤ dev ≤ +6% → 卖出甜区；dev > +6% → 过热区
 *
 * 盘中（含午休）把实时价当成「今天」拼在官网日线之后再算 MA250，等价于收盘后
 * 官网补上当天数据时的口径；实时价的交易日期不晚于最后一根日线时（休市、盘前、
 * 官网已更新）不拼，卡片继续用官网收盘价。实时价拉取失败不影响主流程。
 *
 * 注意：官网接口对休市日（如国庆假期）会返回与上一交易日完全相同
 * 的填充行，解析时按「四价全同」剔除，避免污染 MA250。
 */

export const INDEX_SIGNAL_CODE = "930955";
export const INDEX_SIGNAL_NAME = "中证红利低波动100指数";
export const INDEX_SIGNAL_SHORT_NAME = "红利低波100";

const CSINDEX_API = "https://www.csindex.com.cn/csindex-home/perf/index-perf";
/** 东财快照：中证指数走 secid=2.<code>（实测 930955 可用） */
const QUOTE_API = "https://push2.eastmoney.com/api/qt/stock/get";
const QUOTE_SECID = `2.${INDEX_SIGNAL_CODE}`;
/** f43=最新价 f60=昨收 f86=行情时间(秒) f170=涨跌幅(×100)；f58=名称，备用 */
const QUOTE_FIELDS = "f43,f60,f86,f170,f58,f57";
/**
 * 雪球快照：东财 push2 对同一 IP 的频控很紧（短时间连发会整段拒连），
 * 被掐时用雪球兜底。雪球要求带 `xq_a_token`，从首页 Set-Cookie 里取。
 */
const XUEQIU_HOME = "https://xueqiu.com/";
const XUEQIU_QUOTE_API = "https://stock.xueqiu.com/v5/stock/quote.json";
const XUEQIU_SYMBOL = `CSI${INDEX_SIGNAL_CODE}`;
const XUEQIU_TOKEN_TTL_MS = 6 * 3600 * 1000;
/** 取不到 token 后冷却多久再试，避免每次刷新都白跑一趟首页 */
const XUEQIU_TOKEN_FAIL_TTL_MS = 10 * 60 * 1000;
const MA_WINDOW = 250;
/** Natural days of history to request (250 trading days ≈ 365 natural days) */
const HISTORY_DAYS = 450;
/** 日线缓存时长：盘中只刷实时价时不必反复拉 300 行日线 */
const HISTORY_TTL_MS = 10 * 60 * 1000;
const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

export interface CsIndexPoint {
  /** "YYYYMMDD" */
  tradeDate: string;
  close: number;
  open: number;
  high: number;
  low: number;
}

export interface ParsedIndexHistory {
  indexName: string;
  points: CsIndexPoint[];
}

/** 盘中实时快照（东财 push2），用于补上官网还没发布的当天日线 */
export interface IndexLiveQuote {
  /** 最新价 */
  price: number;
  /** 昨收 */
  prevClose: number;
  /** 涨跌幅（%），如 -1.07 表示 -1.07% */
  changePercent: number;
  /** 报价所属交易日 "YYYYMMDD"（北京时间） */
  tradeDate: string;
  /** 行情时间（ISO），即交易所快照时间 */
  quoteTime: string;
}

/** 纯函数：解析 index-perf 接口 JSON，剔除休市填充行，按日期升序返回 */
export function parseIndexHistory(payload: unknown): ParsedIndexHistory {
  const body = payload as {
    data?: Array<Record<string, unknown>>;
  };
  const raw = Array.isArray(body?.data) ? body.data : [];
  const points: CsIndexPoint[] = [];
  let indexName = "";

  for (const row of raw) {
    const date = String(row?.tradeDate ?? "");
    const close = Number(row?.close);
    if (!/^\d{8}$/.test(date) || !Number.isFinite(close) || close <= 0) continue;
    if (!indexName) {
      indexName = String(row?.indexNameCnAll ?? "").trim();
    }
    points.push({
      tradeDate: date,
      close,
      open: Number(row?.open) || 0,
      high: Number(row?.high) || 0,
      low: Number(row?.low) || 0,
    });
  }

  points.sort((a, b) => a.tradeDate.localeCompare(b.tradeDate));

  // 剔除休市填充行：与前一交易日 OHLC 四价全同（官网假期会复制上一交易日数据）
  const dedup: CsIndexPoint[] = [];
  for (const p of points) {
    const prev = dedup[dedup.length - 1];
    if (
      prev &&
      prev.close === p.close &&
      prev.open === p.open &&
      prev.high === p.high &&
      prev.low === p.low
    ) {
      continue;
    }
    dedup.push(p);
  }

  return { indexName, points: dedup };
}

/**
 * 纯函数：解析东财 push2 快照。
 * 价格字段是整数（930955 以「分」为单位：1175136 → 11751.36）；
 * 传入官网最后一根收盘价时按最接近的除数推断量纲，防止别的指数口径不同。
 * 盘前/停牌时 f43 可能是 "-"，此时返回 null，调用方退回官网收盘价。
 */
export function parseLiveQuote(
  payload: unknown,
  referenceClose?: number,
): IndexLiveQuote | null {
  const data = (payload as { data?: Record<string, unknown> | null } | null)
    ?.data;
  if (!data) return null;

  const rawPrice = toFiniteNumber(data.f43);
  if (rawPrice === null || rawPrice <= 0) return null;

  const rawPrev = toFiniteNumber(data.f60);
  const price = rescaleIndexPrice(rawPrice, referenceClose);
  const prevClose =
    rawPrev !== null && rawPrev > 0
      ? rescaleIndexPrice(rawPrev, referenceClose)
      : 0;

  const rawPct = toFiniteNumber(data.f170);
  const percent = rawPct === null ? null : rawPct / 100;

  return buildLiveQuote({
    price,
    prevClose,
    changePercent: percent,
    epoch: toFiniteNumber(data.f86),
  });
}

/**
 * 纯函数：解析雪球快照（东财被频控时兜底）。
 * 雪球给的已是带小数的指数点位，无需换量纲；timestamp 是毫秒。
 */
export function parseXueqiuQuote(payload: unknown): IndexLiveQuote | null {
  const quote = (
    payload as {
      data?: { quote?: Record<string, unknown> | null } | null;
    } | null
  )?.data?.quote;
  if (!quote) return null;

  const price = toFiniteNumber(quote.current);
  if (price === null || price <= 0) return null;

  return buildLiveQuote({
    price,
    prevClose: toFiniteNumber(quote.last_close) ?? 0,
    changePercent: toFiniteNumber(quote.percent),
    epoch: toFiniteNumber(quote.timestamp),
  });
}

/** 两个快照解析器的共同尾部：时间戳 → 北京时间交易日 + 涨跌幅兜底 */
function buildLiveQuote(input: {
  price: number;
  prevClose: number;
  changePercent: number | null;
  epoch: number | null;
}): IndexLiveQuote | null {
  if (input.epoch === null || input.epoch <= 0) return null;
  // 东财 f86 是秒级、雪球 timestamp 是毫秒，按量级判断
  const when = new Date(
    input.epoch > 1e11 ? input.epoch : input.epoch * 1000,
  );
  if (Number.isNaN(when.getTime())) return null;
  const tradeDate = shanghaiCompactDate(when);
  if (!/^20\d{6}$/.test(tradeDate)) return null;

  let changePercent = input.changePercent;
  if (changePercent === null && input.prevClose > 0) {
    changePercent = (input.price / input.prevClose - 1) * 100;
  }

  return {
    price: roundAmount(input.price),
    prevClose: roundAmount(input.prevClose),
    changePercent: Number.isFinite(changePercent)
      ? roundAmount(changePercent as number)
      : 0,
    tradeDate,
    quoteTime: when.toISOString(),
  };
}

export interface LiveMergeResult {
  points: CsIndexPoint[];
  /** 序列末尾是否为盘中实时价（官网还停在上一交易日） */
  live: boolean;
}

/**
 * 纯函数：把实时快照拼到官网日线之后。
 * 只有「实时价的交易日比最后一根日线新」才拼——休市 / 盘前 / 官网已更新时
 * 实时价与日线同日或更旧，直接用官网收盘价即可。
 */
export function mergeLiveQuote(
  points: CsIndexPoint[],
  quote: IndexLiveQuote | null,
): LiveMergeResult {
  if (!quote || points.length === 0) return { points, live: false };

  const last = points[points.length - 1];
  if (quote.tradeDate <= last.tradeDate) return { points, live: false };

  return {
    // 实时快照只给最新价；开高低无从得知，先留空（只参与 MA250，不落盘展示）
    points: [
      ...points,
      {
        tradeDate: quote.tradeDate,
        close: quote.price,
        open: 0,
        high: 0,
        low: 0,
      },
    ],
    live: true,
  };
}

/** 按偏离度判定策略区间（边界与自动化口径一致） */
export function classifyZone(deviation: number): IndexSignalZone {
  if (deviation < 0) return "buy";
  if (deviation < 3) return "hold";
  if (deviation <= 6) return "sell";
  return "overheat";
}

export interface ComputeSignalOptions {
  /** 末尾是否使用盘中实时价 */
  live?: boolean;
  /** 当日涨跌幅（%），仅实时价有效 */
  changePercent?: number;
}

/** 纯函数：由日线序列计算 MA250 信号 */
export function computeIndexSignal(
  points: CsIndexPoint[],
  indexName: string,
  options: ComputeSignalOptions = {},
): IndexSignal {
  if (points.length < MA_WINDOW) {
    throw new Error(
      `insufficient index history: ${points.length} < ${MA_WINDOW}`,
    );
  }
  const last = points[points.length - 1];
  const window = points.slice(-MA_WINDOW);
  const ma250 = window.reduce((sum, p) => sum + p.close, 0) / MA_WINDOW;
  const deviation = (last.close / ma250 - 1) * 100;

  const signal: IndexSignal = {
    indexCode: INDEX_SIGNAL_CODE,
    indexName: indexName || INDEX_SIGNAL_NAME,
    tradeDate: formatDate(last.tradeDate),
    close: last.close,
    ma250: roundAmount(ma250),
    deviation: roundAmount(deviation),
    zone: classifyZone(deviation),
    updatedAt: new Date().toISOString(),
  };

  if (options.live) {
    signal.live = true;
    if (options.changePercent !== undefined) {
      signal.changePercent = roundAmount(options.changePercent);
    }
  }

  return signal;
}

export interface FetchIndexSignalOptions {
  /** 忽略日线缓存，强制重拉官网日线（手动刷新用） */
  forceHistory?: boolean;
}

export interface IndexHistoryCache {
  indexName: string;
  points: CsIndexPoint[];
  fetchedAt: number;
}

/**
 * Cache state for the index signal service. The cached values are market-wide
 * (index history, Xueqiu token), so the plugin shares one instance; keeping it
 * in an object makes the clock injectable and lets a caller opt out of sharing.
 */
export interface IndexSignalCache {
  history: IndexHistoryCache | null;
  xueqiuToken: { value: string; fetchedAt: number } | null;
  /** 首页请求成功过：既说明网络通，也可能已把 Cookie 存进 Obsidian 的会话 */
  xueqiuHomeReady: boolean;
  xueqiuTokenFailedAt: number;
  /** Injectable clock (defaults to `Date.now`) */
  now: () => number;
}

export function createIndexSignalCache(
  now: () => number = Date.now,
): IndexSignalCache {
  return {
    history: null,
    xueqiuToken: null,
    xueqiuHomeReady: false,
    xueqiuTokenFailedAt: 0,
    now,
  };
}

/** Process-wide cache: the data is global, not vault-specific. */
const defaultCache = createIndexSignalCache();

/**
 * 拉取指数日线 + 盘中实时价并计算信号。
 *
 * 日线默认缓存 10 分钟（官网本就 T+1，重拉只有当天新增一行）；实时价每次都拉，
 * 所以手动刷新 / 打开视图时的自动刷新拿到的都是当下这个时点的价格。
 */
export async function fetchIndexSignal(
  options: FetchIndexSignalOptions = {},
  cache: IndexSignalCache = defaultCache,
): Promise<IndexSignal> {
  const history = await loadIndexHistory(options.forceHistory === true, cache);
  const referenceClose = history.points[history.points.length - 1]?.close;
  // 东财优先（点位口径与官网一致），被频控再走雪球；两边都拿不到就退回官网收盘
  const quote =
    (await fetchLiveIndexQuote(referenceClose)) ??
    (await fetchXueqiuQuote(cache));
  const merged = mergeLiveQuote(history.points, quote);

  return computeIndexSignal(merged.points, history.indexName, {
    live: merged.live,
    changePercent: merged.live ? quote?.changePercent : undefined,
  });
}

async function loadIndexHistory(
  force: boolean,
  cache: IndexSignalCache,
): Promise<IndexHistoryCache> {
  if (
    !force &&
    cache.history &&
    cache.now() - cache.history.fetchedAt < HISTORY_TTL_MS
  ) {
    return cache.history;
  }
  cache.history = {
    ...(await fetchIndexHistory()),
    fetchedAt: cache.now(),
  };
  return cache.history;
}

/** 拉取官网日线（带重试；自定义 header 失败时降级为默认头重试） */
async function fetchIndexHistory(): Promise<{
  indexName: string;
  points: CsIndexPoint[];
}> {
  const end = new Date();
  const start = new Date(end.getTime() - HISTORY_DAYS * 24 * 3600 * 1000);
  const url = `${CSINDEX_API}?indexCode=${INDEX_SIGNAL_CODE}&startDate=${compactDate(
    start,
  )}&endDate=${compactDate(end)}`;

  let lastError: unknown = null;
  for (let attempt = 0; attempt <= 2; attempt++) {
    try {
      const payload = await requestIndexPayload(url, attempt === 0);
      const { indexName, points } = parseIndexHistory(payload);
      if (points.length > 0) return { indexName, points };
      lastError = new Error("empty index history payload");
    } catch (e) {
      lastError = e;
    }
    if (attempt < 2) await sleep(700);
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("index signal fetch failed");
}

/**
 * 拉取东财盘中快照；失败只记日志并返回 null（交给雪球兜底）。
 * 不做重试：东财 push2 的频控是「短时间连发整段拒连」，重试只会把 IP 打得更黑。
 */
async function fetchLiveIndexQuote(
  referenceClose?: number,
): Promise<IndexLiveQuote | null> {
  const url = `${QUOTE_API}?secid=${QUOTE_SECID}&fields=${QUOTE_FIELDS}`;
  try {
    const res = await requestUrl({ url });
    const quote = parseLiveQuote(res.json, referenceClose);
    if (quote) return quote;
    console.warn("Finance Dashboard: empty East Money index quote");
  } catch (e) {
    console.warn("Finance Dashboard: East Money index quote failed", e);
  }
  return null;
}

/** 拉取雪球 token（`xq_a_token`），缓存 6 小时；失败冷却 10 分钟 */
async function getXueqiuToken(
  cache: IndexSignalCache,
): Promise<string | null> {
  if (
    cache.xueqiuToken &&
    cache.now() - cache.xueqiuToken.fetchedAt < XUEQIU_TOKEN_TTL_MS
  ) {
    return cache.xueqiuToken.value;
  }
  if (cache.now() - cache.xueqiuTokenFailedAt < XUEQIU_TOKEN_FAIL_TTL_MS) {
    return null;
  }

  try {
    const res = await requestUrl({
      url: XUEQIU_HOME,
      headers: { "User-Agent": BROWSER_UA },
    });
    cache.xueqiuHomeReady = true;
    const cookies =
      res.headers?.["set-cookie"] ?? res.headers?.["Set-Cookie"] ?? "";
    const match = /xq_a_token=([^;,\s]+)/.exec(cookies);
    if (!match) {
      // 读不到 Set-Cookie 时仍可赌一把 Obsidian 自己的 Cookie 会话
      return null;
    }
    cache.xueqiuToken = { value: match[1], fetchedAt: cache.now() };
    return match[1];
  } catch (e) {
    console.warn("Finance Dashboard: Xueqiu token fetch failed", e);
    cache.xueqiuTokenFailedAt = cache.now();
    return null;
  }
}

/** 雪球盘中快照（东财被频控时的兜底）；失败同样返回 null */
async function fetchXueqiuQuote(
  cache: IndexSignalCache,
): Promise<IndexLiveQuote | null> {
  const token = await getXueqiuToken(cache);
  if (!token && !cache.xueqiuHomeReady) return null;

  try {
    const res = await requestUrl({
      url: `${XUEQIU_QUOTE_API}?symbol=${XUEQIU_SYMBOL}&extend=detail`,
      headers: {
        "User-Agent": BROWSER_UA,
        ...(token ? { Cookie: `xq_a_token=${token}` } : {}),
      },
      throw: false,
    });
    if (res.status !== 200) {
      // token 过期 / 会话里没有 Cookie（雪球回 400016）：清缓存并冷却，别每次刷新都白跑
      cache.xueqiuToken = null;
      cache.xueqiuHomeReady = false;
      cache.xueqiuTokenFailedAt = cache.now();
      console.warn(`Finance Dashboard: Xueqiu quote status ${res.status}`);
      return null;
    }
    const quote = parseXueqiuQuote(res.json);
    if (!quote) console.warn("Finance Dashboard: empty Xueqiu index quote");
    return quote;
  } catch (e) {
    console.warn("Finance Dashboard: Xueqiu index quote failed", e);
    return null;
  }
}

/**
 * 官网首选带浏览器 UA/Referer 请求（更稳）；若被拒则降级为 Obsidian 默认
 * 网络头重试（实测官网对默认头同样放行）。
 */
async function requestIndexPayload(
  url: string,
  withBrowserHeaders: boolean,
): Promise<unknown> {
  if (withBrowserHeaders) {
    try {
      const res = await requestUrl({
        url,
        headers: {
          "User-Agent": BROWSER_UA,
          Referer: "https://www.csindex.com.cn/",
        },
      });
      return res.json;
    } catch {
      // fall through to the default-header attempt below
    }
  }
  const res = await requestUrl({ url });
  return res.json;
}

function compactDate(d: Date): string {
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(
    d.getDate(),
  ).padStart(2, "0")}`;
}

/** "20261012" → "2026-10-12" */
function formatDate(compact: string): string {
  return `${compact.slice(0, 4)}-${compact.slice(4, 6)}-${compact.slice(6, 8)}`;
}

/** 北京时间的交易日（"YYYYMMDD"）：A 股无夏令时，固定 UTC+8 */
const SHANGHAI_DATE_FORMAT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function shanghaiCompactDate(date: Date): string {
  try {
    return SHANGHAI_DATE_FORMAT.format(date).replace(/\D/g, "");
  } catch {
    // Intl 缺失（极老运行时）时退回固定 UTC+8
    const utc8 = new Date(date.getTime() + 8 * 3600 * 1000);
    return `${utc8.getUTCFullYear()}${String(utc8.getUTCMonth() + 1).padStart(
      2,
      "0",
    )}${String(utc8.getUTCDate()).padStart(2, "0")}`;
  }
}

/** 东财数字字段：可能是 number，也可能是 "-" / "" 这类占位串 */
function toFiniteNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string") {
    const text = value.trim();
    if (!text || text === "-") return null;
    const parsed = Number(text);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * 东财指数价格是整数量纲（930955 为「分」）。有官网收盘价作参考时，
 * 在常见除数里挑最接近的那个，避免不同品种（万分位）把价格放大 100 倍。
 */
function rescaleIndexPrice(raw: number, referenceClose?: number): number {
  if (!referenceClose || referenceClose <= 0) return raw / 100;

  let best = raw / 100;
  let bestError = Math.abs(best / referenceClose - 1);
  for (const divisor of [1, 10, 1000, 10000]) {
    const value = raw / divisor;
    const error = Math.abs(value / referenceClose - 1);
    if (error < bestError) {
      best = value;
      bestError = error;
    }
  }
  return best;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

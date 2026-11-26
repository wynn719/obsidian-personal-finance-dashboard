import test from "node:test";
import assert from "node:assert/strict";

const svc = await import(process.env.MARKET_BUNDLE);
const {
  classifyZone,
  computeIndexSignal,
  createIndexSignalCache,
  mergeLiveQuote,
  parseIndexHistory,
  parseLiveQuote,
  parseXueqiuQuote,
} = svc;

/** 东财 930955 快照（2026-11-23 13:08 北京时间，f86 为秒级时间戳） */
const LIVE_PAYLOAD = {
  rc: 0,
  data: {
    f43: 1175136,
    f60: 1187827,
    f86: 1795410490,
    f170: -107,
    f57: "930955",
    f58: "红利低波100",
  },
};

const LIVE_QUOTE = {
  price: 11751.36,
  prevClose: 11878.27,
  changePercent: -1.07,
  tradeDate: "20261123",
  quoteTime: "2026-11-23T05:08:10.000Z",
};

/** 以 2026-11-20 为最后一根，往前推 count 根日线 */
function makeHistory(count, { close = 1000, lastClose } = {}) {
  const last = Date.UTC(2026, 10, 20);
  const points = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(last - (count - 1 - i) * 24 * 3600 * 1000);
    const value = i === count - 1 && lastClose !== undefined ? lastClose : close;
    points.push({
      tradeDate: `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(
        2,
        "0",
      )}${String(d.getUTCDate()).padStart(2, "0")}`,
      close: value,
      open: value,
      high: value,
      low: value,
    });
  }
  return points;
}

test("parseIndexHistory sorts by date and keeps OHLC", () => {
  const { indexName, points } = parseIndexHistory({
    data: [
      {
        tradeDate: "20261120",
        close: 11878.27,
        open: 11865,
        high: 11878.27,
        low: 11751.18,
        indexNameCnAll: "中证红利低波动100指数",
      },
      {
        tradeDate: "20261119",
        close: 11923.04,
        open: 11954.39,
        high: 11972.78,
        low: 11867.64,
      },
    ],
  });

  assert.equal(indexName, "中证红利低波动100指数");
  assert.deepEqual(
    points.map((p) => p.tradeDate),
    ["20261119", "20261120"],
  );
  assert.equal(points[1].close, 11878.27);
  assert.equal(points[1].low, 11751.18);
});

test("parseIndexHistory drops holiday filler rows (identical OHLC)", () => {
  const row = {
    tradeDate: "20261001",
    close: 11600,
    open: 11590,
    high: 11610,
    low: 11580,
  };
  const { points } = parseIndexHistory({
    data: [
      row,
      // 国庆休市：官网把上一交易日原样复制一份
      { ...row, tradeDate: "20261002" },
      { ...row, tradeDate: "20261003" },
      {
        tradeDate: "20261009",
        close: 11650,
        open: 11640,
        high: 11660,
        low: 11630,
      },
    ],
  });

  assert.deepEqual(
    points.map((p) => p.tradeDate),
    ["20261001", "20261009"],
  );
});

test("parseIndexHistory ignores malformed rows", () => {
  const { points } = parseIndexHistory({
    data: [
      { tradeDate: "2026-11-20", close: 11878.27 },
      { tradeDate: "20261120", close: 0 },
      { tradeDate: "20261121", close: 11800 },
    ],
  });

  assert.deepEqual(
    points.map((p) => p.tradeDate),
    ["20261121"],
  );
});

test("classifyZone boundaries match the documented rubric", () => {
  assert.equal(classifyZone(-0.01), "buy");
  assert.equal(classifyZone(0), "hold");
  assert.equal(classifyZone(2.99), "hold");
  assert.equal(classifyZone(3), "sell");
  assert.equal(classifyZone(6), "sell");
  assert.equal(classifyZone(6.01), "overheat");
});

test("computeIndexSignal uses the last 250 closes", () => {
  const points = makeHistory(250, { close: 1000 });
  points[points.length - 1].close = 1100;

  const signal = computeIndexSignal(points, "测试指数");
  const expectedMa = (249 * 1000 + 1100) / 250;

  assert.equal(signal.tradeDate, "2026-11-20");
  assert.equal(signal.close, 1100);
  assert.equal(signal.ma250, Math.round(expectedMa * 100) / 100);
  assert.equal(signal.zone, "overheat");
  assert.ok(signal.deviation > 9.9 && signal.deviation < 10.1);
  assert.equal(signal.live, undefined);
  assert.equal(signal.changePercent, undefined);
});

test("computeIndexSignal refuses to compute without 250 days", () => {
  assert.throws(
    () => computeIndexSignal(makeHistory(249), "测试指数"),
    /insufficient index history/,
  );
});

test("computeIndexSignal marks intraday quotes as live", () => {
  const points = makeHistory(250);
  const signal = computeIndexSignal(points, "测试指数", {
    live: true,
    changePercent: -1.07,
  });

  assert.equal(signal.live, true);
  assert.equal(signal.changePercent, -1.07);
});

test("parseLiveQuote rescales integer cents and reads the Beijing trade date", () => {
  const quote = parseLiveQuote(LIVE_PAYLOAD, 11878.27);

  assert.deepEqual(quote, LIVE_QUOTE);
});

test("parseLiveQuote falls back to /100 without a reference close", () => {
  const quote = parseLiveQuote(LIVE_PAYLOAD);
  assert.equal(quote.price, 11751.36);
  assert.equal(quote.prevClose, 11878.27);
});

test("parseLiveQuote handles the pre-open \"-\" placeholder", () => {
  assert.equal(parseLiveQuote({ data: { f43: "-", f60: 1187827 } }), null);
  assert.equal(parseLiveQuote({ data: null }), null);
  assert.equal(
    parseLiveQuote({ data: { f43: 1175136, f60: 1187827 } }),
    null,
    "missing f86 means we cannot tell which trading day the quote belongs to",
  );
});

test("parseLiveQuote accepts both second and millisecond f86 stamps", () => {
  const sec = parseLiveQuote(LIVE_PAYLOAD, 11878.27);
  const ms = parseLiveQuote(
    { data: { ...LIVE_PAYLOAD.data, f86: 1795410490000 } },
    11878.27,
  );

  assert.equal(sec.tradeDate, "20261123");
  assert.equal(ms.tradeDate, "20261123");
  assert.equal(ms.price, sec.price);
});

/** 雪球 CSI930955 快照（2026-11-23 13:32，timestamp 为毫秒） */
const XUEQIU_PAYLOAD = {
  data: {
    quote: {
      symbol: "CSI930955",
      name: "红利低波100",
      current: 11762.5499,
      percent: -0.97,
      chg: -115.7192,
      last_close: 11878.2691,
      timestamp: 1795411940000,
    },
  },
};

test("parseXueqiuQuote reads decimal points and millisecond stamps", () => {
  assert.deepEqual(parseXueqiuQuote(XUEQIU_PAYLOAD), {
    price: 11762.55,
    prevClose: 11878.27,
    changePercent: -0.97,
    tradeDate: "20261123",
    quoteTime: "2026-11-23T05:32:20.000Z",
  });
});

test("parseXueqiuQuote derives the change when percent is missing", () => {
  const quote = parseXueqiuQuote({
    data: {
      quote: {
        current: 110,
        last_close: 100,
        timestamp: 1795411940000,
      },
    },
  });

  assert.equal(quote.changePercent, 10);
});

test("parseXueqiuQuote rejects an empty quote", () => {
  assert.equal(parseXueqiuQuote({ data: { quote: null } }), null);
  assert.equal(
    parseXueqiuQuote({
      data: { quote: { current: 0, timestamp: 1795411940000 } },
    }),
    null,
  );
});

test("mergeLiveQuote appends the intraday point only when it is newer", () => {
  const history = makeHistory(250, { lastClose: 11878.27 });
  const merged = mergeLiveQuote(history, LIVE_QUOTE);

  assert.equal(merged.live, true);
  assert.equal(merged.points.length, history.length + 1);
  assert.equal(merged.points[merged.points.length - 1].tradeDate, "20261123");
  assert.equal(merged.points[merged.points.length - 1].close, 11751.36);
  // 原始数组不被改写（store 里可能还留着上一份缓存）
  assert.equal(history.length, 250);
});

test("mergeLiveQuote keeps the official close when the quote is not newer", () => {
  const history = makeHistory(250, { lastClose: 11878.27 });
  const sameDay = { ...LIVE_QUOTE, tradeDate: "20261120", price: 11800 };
  const older = { ...LIVE_QUOTE, tradeDate: "20261119", price: 11800 };

  for (const quote of [sameDay, older, null]) {
    const merged = mergeLiveQuote(history, quote);
    assert.equal(merged.live, false);
    assert.equal(merged.points, history);
  }
  assert.equal(mergeLiveQuote([], LIVE_QUOTE).live, false);
});

test("live quote shifts the MA250 window like the official close would", () => {
  const history = makeHistory(250, { lastClose: 11878.27 });
  const merged = mergeLiveQuote(history, LIVE_QUOTE);
  const signal = computeIndexSignal(merged.points, "中证红利低波动100指数", {
    live: merged.live,
    changePercent: LIVE_QUOTE.changePercent,
  });

  // 最后一根从「官网 11-20 收盘」变成「实时 11-23 价」，窗口整体后移一天
  const window = merged.points.slice(-250);
  const expectedMa =
    window.reduce((sum, p) => sum + p.close, 0) / window.length;
  const expectedDev = Math.round((LIVE_QUOTE.price / expectedMa - 1) * 10000) / 100;

  assert.equal(signal.tradeDate, "2026-11-23");
  assert.equal(signal.close, 11751.36);
  assert.equal(signal.ma250, Math.round(expectedMa * 100) / 100);
  assert.equal(signal.deviation, expectedDev);
  assert.equal(signal.live, true);
  assert.equal(signal.changePercent, -1.07);
});

test("index-signal caches are independent instances with an injectable clock", () => {
  let now = 1000;
  const a = createIndexSignalCache(() => now);
  const b = createIndexSignalCache(() => now);

  assert.deepEqual(
    [a.history, a.xueqiuToken, a.xueqiuHomeReady, a.xueqiuTokenFailedAt],
    [null, null, false, 0],
  );

  a.history = { indexName: "x", points: [], fetchedAt: 1 };
  assert.equal(b.history, null);

  now = 2000;
  assert.equal(a.now(), 2000);
  assert.equal(b.now(), 2000);
});

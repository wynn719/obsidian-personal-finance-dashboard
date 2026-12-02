import test from "node:test";
import assert from "node:assert/strict";

const store = await import(process.env.MISC_BUNDLE);
const { MiscMarkdownParser, MiscMarkdownSerializer } = store;

const SIGNAL = {
  indexCode: "930955",
  indexName: "中证红利低波动100指数",
  tradeDate: "2026-11-23",
  close: 11751.36,
  ma250: 11688.2,
  deviation: 0.54,
  zone: "hold",
  updatedAt: "2026-11-23T05:08:10.000Z",
};

/** 老版本（9 列，无 CostPrice）写出来的持仓 —— 升级后必须还能读 */
const LEGACY_HOLDINGS = [
  "# Stock Holdings",
  "",
  "| Name | Amount | Symbol | Shares | Price | Change% | Currency | FXRate | UpdatedAt |",
  "|------|--------|--------|--------|-------|---------|----------|--------|-----------|",
  "| 五粮液 | 42696 | 000858 | 600 | 71.16 | -0.68 | CNY | 1 | 2026-09-09T07:48:33.686Z |",
  "",
].join("\n");

/** 老版本（8 列）写出来的 Misc.md —— 升级后必须还能读 */
const LEGACY_MISC = [
  "# Stock Holdings",
  "",
  "# Index Signal",
  "",
  "| IndexCode | Name | TradeDate | Close | MA250 | Deviation% | Zone | UpdatedAt |",
  "|-----------|------|-----------|-------|-------|------------|------|-----------|",
  "| 930955 | 中证红利低波动100指数 | 2026-11-20 | 11878.27 | 11688.2 | 1.63 | hold | 2026-11-23T05:07:10.295Z |",
  "",
].join("\n");

test("round-trips a live intraday signal through Misc.md", () => {
  const data = {
    stockHoldings: [],
    indexSignal: { ...SIGNAL, live: true, changePercent: -1.07 },
  };

  const markdown = MiscMarkdownSerializer.serialize(data);
  const parsed = MiscMarkdownParser.parse(markdown);

  assert.deepEqual(parsed.indexSignal, data.indexSignal);
});

test("writes the live columns for a cached close (non-live)", () => {
  const data = { stockHoldings: [], indexSignal: { ...SIGNAL } };
  const markdown = MiscMarkdownSerializer.serialize(data);

  // Live=0、Change% 留空：官网收盘价不需要盘中涨跌幅
  assert.match(markdown, /\| hold \| 2026-11-23T05:08:10\.000Z \| 0 \| {2}\|/);

  const parsed = MiscMarkdownParser.parse(markdown);
  assert.equal(parsed.indexSignal.live, undefined);
  assert.equal(parsed.indexSignal.changePercent, undefined);
  assert.equal(parsed.indexSignal.tradeDate, "2026-11-23");
});

test("still parses the legacy 8-column Index Signal table", () => {
  const parsed = MiscMarkdownParser.parse(LEGACY_MISC);

  assert.equal(parsed.indexSignal.indexCode, "930955");
  assert.equal(parsed.indexSignal.tradeDate, "2026-11-20");
  assert.equal(parsed.indexSignal.close, 11878.27);
  assert.equal(parsed.indexSignal.ma250, 11688.2);
  assert.equal(parsed.indexSignal.deviation, 1.63);
  assert.equal(parsed.indexSignal.zone, "hold");
  assert.equal(parsed.indexSignal.live, undefined);
  assert.equal(parsed.indexSignal.changePercent, undefined);
});

test("drops an Index Signal row with an unknown zone", () => {
  const broken = LEGACY_MISC.replace("| hold |", "| moon |");
  assert.equal(MiscMarkdownParser.parse(broken).indexSignal, undefined);
});

test("parses legacy 9-column holdings without a cost price", () => {
  const parsed = MiscMarkdownParser.parse(LEGACY_HOLDINGS);
  const holding = parsed.stockHoldings[0];

  assert.equal(holding.name, "五粮液");
  assert.equal(holding.symbol, "000858");
  assert.equal(holding.shares, 600);
  assert.equal(holding.price, 71.16);
  assert.equal(holding.costPrice, undefined);
  assert.equal(holding.quoteTime, "2026-09-09T07:48:33.686Z");
});

test("round-trips a holding with a cost price through Misc.md", () => {
  const data = {
    stockHoldings: [
      {
        id: "h1",
        name: "五粮液",
        amount: 42696,
        symbol: "000858",
        shares: 600,
        currency: "CNY",
        fxRate: 1,
        price: 71.16,
        costPrice: 60.5,
        priceChangePercent: -0.68,
        quoteTime: "2026-09-09T07:48:33.686Z",
      },
    ],
  };

  const markdown = MiscMarkdownSerializer.serialize(data);
  assert.match(markdown, /\| CostPrice \| UpdatedAt \|/);
  assert.match(markdown, /\| 60\.5 \| 2026-09-09T07:48:33\.686Z \|/);

  const parsed = MiscMarkdownParser.parse(markdown).stockHoldings[0];
  assert.equal(parsed.costPrice, 60.5);
  assert.equal(parsed.quoteTime, "2026-09-09T07:48:33.686Z");
});

test("empty cost price does not shift the timestamp column", () => {
  const data = {
    stockHoldings: [
      {
        id: "h2",
        name: "招商银行",
        amount: 4086,
        symbol: "600036",
        shares: 100,
        currency: "CNY",
        fxRate: 1,
        price: 40.86,
        quoteTime: "2026-09-09T07:48:33.686Z",
      },
    ],
  };

  const markdown = MiscMarkdownSerializer.serialize(data);
  // FXRate 后是空成本价，再后面才是时间戳
  assert.match(markdown, /\| 1 \| {2}\| 2026-09-09T07:48:33\.686Z \|/);

  const parsed = MiscMarkdownParser.parse(markdown).stockHoldings[0];
  assert.equal(parsed.costPrice, undefined);
  assert.equal(parsed.quoteTime, "2026-09-09T07:48:33.686Z");
});

test("parses zero and negative diluted costs, and ignores invalid text", () => {
  const row = [
    "# Stock Holdings",
    "",
    "| Name | Amount | Symbol | Shares | Price | Change% | Currency | FXRate | CostPrice | UpdatedAt |",
    "|------|--------|--------|--------|-------|---------|----------|--------|-----------|-----------|",
    "| 招商银行 | 4086 | 600036 | 100 | 40.86 | 0 | CNY | 1 | 0 | 2026-09-09T07:48:33.686Z |",
    "| 五粮液 | 42696 | 000858 | 600 | 71.16 | 0 | CNY | 1 | -80 | 2026-09-09T07:48:34.686Z |",
    "| 长江电力 | 109395 | 600900 | 3900 | 28.05 | 0 | CNY | 1 | n/a | 2026-09-09T07:48:35.686Z |",
    "",
  ].join("\n");

  const parsed = MiscMarkdownParser.parse(row);
  assert.equal(parsed.stockHoldings.length, 3);
  assert.equal(parsed.stockHoldings[0].costPrice, 0);
  assert.equal(parsed.stockHoldings[0].quoteTime, "2026-09-09T07:48:33.686Z");
  assert.equal(parsed.stockHoldings[1].costPrice, -80);
  assert.equal(parsed.stockHoldings[1].quoteTime, "2026-09-09T07:48:34.686Z");
  assert.equal(parsed.stockHoldings[2].costPrice, undefined);
  assert.equal(parsed.stockHoldings[2].quoteTime, "2026-09-09T07:48:35.686Z");
});

test("round-trips a negative diluted cost through Misc.md", () => {
  const data = {
    stockHoldings: [
      {
        id: "h-neg",
        name: "中国神华",
        amount: 137257,
        symbol: "601088",
        shares: 2900,
        currency: "CNY",
        fxRate: 1,
        price: 47.33,
        costPrice: -8.5,
        quoteTime: "2026-09-09T07:48:33.686Z",
      },
    ],
  };

  const markdown = MiscMarkdownSerializer.serialize(data);
  assert.match(markdown, /\| -8\.5 \| 2026-09-09T07:48:33\.686Z \|/);

  const parsed = MiscMarkdownParser.parse(markdown).stockHoldings[0];
  assert.equal(parsed.costPrice, -8.5);
  assert.equal(parsed.quoteTime, "2026-09-09T07:48:33.686Z");
});

test("round-trips recurring expense rules through Misc.md", () => {
  const data = {
    stockHoldings: [],
    recurringExpenses: [
      {
        id: "r1",
        name: "iCloud 存储",
        amount: 6,
        category: "订阅",
        frequency: "monthly",
        startDate: "2025-01-15",
      },
      {
        id: "r2",
        name: "健身房",
        amount: 120,
        category: "健身",
        frequency: "weekly",
        startDate: "2025-03-03",
        endDate: "2026-06-30",
        note: "年卡",
      },
    ],
  };

  const markdown = MiscMarkdownSerializer.serialize(data);
  assert.match(markdown, /# Recurring Expenses/);
  assert.match(markdown, /\| monthly \| 2025-01-15 \| {2}\| {2}\|/);

  const parsed = MiscMarkdownParser.parse(markdown);
  assert.equal(parsed.recurringExpenses.length, 2);

  const icloud = parsed.recurringExpenses.find((r) => r.name === "iCloud 存储");
  assert.equal(icloud.amount, 6);
  assert.equal(icloud.category, "订阅");
  assert.equal(icloud.frequency, "monthly");
  assert.equal(icloud.startDate, "2025-01-15");
  assert.equal(icloud.endDate, undefined);
  assert.equal(icloud.note, undefined);

  const gym = parsed.recurringExpenses.find((r) => r.name === "健身房");
  assert.equal(gym.frequency, "weekly");
  assert.equal(gym.endDate, "2026-06-30");
  assert.equal(gym.note, "年卡");
});

test("accepts Chinese section titles and frequency labels", () => {
  const markdown = [
    "# 经常性支出",
    "",
    "| Name | Amount | Category | Frequency | StartDate | EndDate | Note |",
    "|------|--------|----------|-----------|-----------|---------|------|",
    "| 房租 | 5500 | 房租 | 每月 | 2026-01-01 |  |  |",
    "| 保洁 | 120 | 家政 | 每周 | 2026-01-03 | 2026-12-31 |  |",
    "",
  ].join("\n");

  const parsed = MiscMarkdownParser.parse(markdown);
  assert.deepEqual(
    parsed.recurringExpenses.map((r) => [r.name, r.frequency]),
    [
      ["房租", "monthly"],
      ["保洁", "weekly"],
    ],
  );
});

test("skips broken recurring rows and leaves old files without the section empty", () => {
  const broken = [
    "# Recurring Expenses",
    "",
    "| Name | Amount | Category | Frequency | StartDate | EndDate | Note |",
    "|------|--------|----------|-----------|-----------|---------|------|",
    "|  | 10 | 订阅 | monthly | 2026-01-01 |  |  |",
    "| 零元 | 0 | 订阅 | monthly | 2026-01-01 |  |  |",
    "| 怪频率 | 10 | 订阅 | yearly | 2026-01-01 |  |  |",
    "| 反向 | 10 | 订阅 | monthly | 2026-05-01 | 2026-01-01 |  |",
    "| 正常 | 10 | 订阅 | monthly | 2026-01-01 |  |  |",
    "",
  ].join("\n");

  const parsed = MiscMarkdownParser.parse(broken);
  assert.equal(parsed.recurringExpenses.length, 1);
  assert.equal(parsed.recurringExpenses[0].name, "正常");

  assert.equal(MiscMarkdownParser.parse(LEGACY_MISC).recurringExpenses, undefined);
});

test("round-trips the market turnover snapshot and weekly history", () => {
  const data = {
    stockHoldings: [],
    marketTurnover: {
      tradeDate: "2026-12-02",
      aShareYi: 18182.76,
      prevAShareYi: 17000.25,
      aShareChangePct: 6.96,
      compareBasis: "same-time",
      hsTechYi: 447.39,
      week: [
        { date: "2026-12-01", aShareYi: 17000.25 },
        { date: "2026-12-02", aShareYi: 18182.76 },
      ],
      updatedAt: "2026-12-02T07:00:00.000Z",
      live: true,
    },
  };

  const markdown = MiscMarkdownSerializer.serialize(data);
  assert.match(markdown, /# Market Turnover\n/);
  assert.match(markdown, /# Market Turnover Week\n/);

  const parsed = MiscMarkdownParser.parse(markdown);
  assert.deepEqual(parsed.marketTurnover, data.marketTurnover);
});

test("parses Chinese market-turnover section titles", () => {
  const markdown = [
    "# 两市成交",
    "",
    "| TradeDate | AShare(100M) | PrevAShare(100M) | Change% | Basis | HsTech(100M HKD) | UpdatedAt | Live |",
    "|-----------|--------------|------------------|---------|-------|------------------|-----------|------|",
    "| 2026-12-02 | 18182.76 | 17000.25 | 6.96 | same-time | 447.39 | 2026-12-02T07:00:00.000Z | 1 |",
    "",
    "# 两市成交周",
    "",
    "| Date | AShare(100M) |",
    "|------|--------------|",
    "| 2026-12-01 | 17000.25 |",
    "| 2026-12-02 | 18182.76 |",
    "",
  ].join("\n");

  const parsed = MiscMarkdownParser.parse(markdown);
  assert.equal(parsed.marketTurnover.tradeDate, "2026-12-02");
  assert.equal(parsed.marketTurnover.live, true);
  assert.equal(parsed.marketTurnover.week.length, 2);
});

test("accepts empty optional turnover columns", () => {
  const markdown = [
    "# Market Turnover",
    "",
    "| TradeDate | AShare(100M) | PrevAShare(100M) | Change% | Basis | HsTech(100M HKD) | UpdatedAt | Live |",
    "|-----------|--------------|------------------|---------|-------|------------------|-----------|------|",
    "| 2026-12-02 | 100 |  |  | full-day |  | 2026-12-02T07:00:00.000Z | 0 |",
    "",
  ].join("\n");

  const parsed = MiscMarkdownParser.parse(markdown).marketTurnover;
  assert.equal(parsed.aShareYi, 100);
  assert.equal(parsed.prevAShareYi, undefined);
  assert.equal(parsed.aShareChangePct, undefined);
  assert.equal(parsed.hsTechYi, undefined);
  assert.equal(parsed.live, false);
  assert.deepEqual(parsed.week, []);
});

test("drops a malformed turnover row and bad weekly rows", () => {
  const broken = [
    "# Market Turnover",
    "",
    "| TradeDate | AShare(100M) | PrevAShare(100M) | Change% | Basis | HsTech(100M HKD) | UpdatedAt | Live |",
    "|-----------|--------------|------------------|---------|-------|------------------|-----------|------|",
    "| 2026-13-40 | 100 |  |  | full-day |  |  | 0 |",
    "",
    "# Market Turnover Week",
    "",
    "| Date | AShare(100M) |",
    "|------|--------------|",
    "| 2026-12-01 | 17000.25 |",
    "| 2026-12-01 | 18000 |",
    "| not-a-date | 1 |",
    "| 2026-12-02 | -1 |",
    "",
  ].join("\n");

  assert.equal(MiscMarkdownParser.parse(broken).marketTurnover, undefined);
  assert.equal(
    MiscMarkdownParser.parse(LEGACY_MISC).marketTurnover,
    undefined,
  );
});

test("keeps the main turnover row when weekly rows are partly broken", () => {
  const markdown = [
    "# Market Turnover",
    "",
    "| TradeDate | AShare(100M) | PrevAShare(100M) | Change% | Basis | HsTech(100M HKD) | UpdatedAt | Live |",
    "|-----------|--------------|------------------|---------|-------|------------------|-----------|------|",
    "| 2026-12-02 | 18182.76 | 18995.65 | -4.28 | full-day | 502.91 | 2026-12-02T08:14:46.846Z | 0 |",
    "",
    "# Market Turnover Week",
    "",
    "| Date | AShare(100M) |",
    "|------|--------------|",
    "| 2026-12-02 | 18182.76 |",
    "| 2026-12-01 | 18995.65 |",
    "| 2026-12-01 | 19000 |",
    "| bad-date | 1 |",
    "| 2026-12-03 | -1 |",
    "",
  ].join("\n");

  const parsed = MiscMarkdownParser.parse(markdown).marketTurnover;
  assert.equal(parsed.tradeDate, "2026-12-02");
  assert.deepEqual(parsed.week, [
    { date: "2026-12-01", aShareYi: 18995.65 },
    { date: "2026-12-02", aShareYi: 18182.76 },
  ]);
});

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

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

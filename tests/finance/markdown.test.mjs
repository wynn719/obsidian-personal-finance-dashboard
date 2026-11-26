import test from "node:test";
import assert from "node:assert/strict";

const bundle = await import(process.env.FINANCE_BUNDLE);
const {
  MarkdownParser,
  MarkdownSerializer,
  MiscMarkdownParser,
  MiscMarkdownSerializer,
} = bundle;

// ============================================================ year files

const YEAR_MD = [
  "# Asset Snapshots",
  "",
  "## 2026-02",
  "",
  "> 二月备注",
  "",
  "| Category | Amount | Details |",
  "|----------|--------|---------|",
  "| 现金 | 100 | 招商 |",
  "| 股票 | 200.5 | |",
  "",
  "## 2026-01",
  "",
  "| Category | Amount | Details |",
  "|----------|--------|---------|",
  "| 现金 | 80 | |",
  "",
  "# Cash Flow Records",
  "",
  "| Date | Type | Category | Amount | Note |",
  "|------|------|----------|--------|------|",
  "| 2026-01-05 | income | 工资 | 10 | 一月 |",
  "| 2026-02-20 | expense | 餐饮 | 5 | |",
  "",
  "# Dividend Records",
  "",
  "| Date | Stock | Amount | Note |",
  "|------|-------|--------|------|",
  "| 2026-02-15 | 乙 | 7 | |",
  "| 2026-01-15 | 甲 | 3 | 首笔 |",
  "",
].join("\n");

test("MarkdownParser reads snapshots, notes, details, flows and dividends", () => {
  const data = MarkdownParser.parse(YEAR_MD);

  assert.equal(data.assetSnapshots.length, 2);
  const feb = data.assetSnapshots.find((s) => s.month === "2026-02");
  assert.equal(feb.note, "二月备注");
  assert.deepEqual(
    feb.categories.map((c) => [c.category, c.amount, c.details]),
    [
      ["现金", 100, "招商"],
      ["股票", 200.5, undefined],
    ],
  );
  assert.equal(feb.totalAssets, 300.5);

  assert.equal(data.cashFlowRecords.length, 2);
  assert.equal(data.cashFlowRecords[0].type, "income");
  assert.equal(data.cashFlowRecords[0].note, "一月");

  assert.equal(data.dividendRecords.length, 2);
  assert.equal(data.dividendRecords[1].note, "首笔");
});

test("an empty or section-less document parses to empty arrays", () => {
  for (const markdown of ["", "# Something Else\n\n| A | B |\n|---|---|\n| 1 | 2 |\n"]) {
    const data = MarkdownParser.parse(markdown);
    assert.deepEqual(data.assetSnapshots, []);
    assert.deepEqual(data.cashFlowRecords, []);
    assert.deepEqual(data.dividendRecords, []);
  }
});

test("MarkdownSerializer sorts snapshots and flows newest first, dividends oldest first", () => {
  const text = MarkdownSerializer.serialize(MarkdownParser.parse(YEAR_MD));

  assert.ok(text.indexOf("## 2026-02") < text.indexOf("## 2026-01"));
  assert.ok(text.indexOf("2026-02-20") < text.indexOf("2026-01-05"));
  assert.ok(text.indexOf("2026-01-15") < text.indexOf("2026-02-15"));
  assert.match(text, /> 二月备注/);
});

test("year-file Markdown round-trips without losing data", () => {
  // The serializer imposes its own ordering, so compare sorted records.
  const stripIds = (data) => ({
    assetSnapshots: [...data.assetSnapshots]
      .map(({ id, ...rest }) => rest)
      .sort((a, b) => a.month.localeCompare(b.month)),
    cashFlowRecords: [...data.cashFlowRecords]
      .map(({ id, ...rest }) => rest)
      .sort((a, b) => a.date.localeCompare(b.date)),
    dividendRecords: [...data.dividendRecords]
      .map(({ id, ...rest }) => rest)
      .sort((a, b) => a.date.localeCompare(b.date)),
  });

  const once = MarkdownParser.parse(YEAR_MD);
  const twice = MarkdownParser.parse(MarkdownSerializer.serialize(once));

  assert.deepEqual(stripIds(twice), stripIds(once));
});

// ============================================================== Misc file

const MISC_MD = [
  "# Stock Holdings",
  "",
  "| Name | Amount | Symbol | Shares | Price | Change% | Currency | FXRate | CostPrice | UpdatedAt |",
  "|------|--------|--------|--------|-------|---------|----------|--------|-----------|-----------|",
  "| 茅台 | 100 | 600519 | 1 | 100 | 1.5 | CNY | 1 | 80 | 2026-11-01T00:00:00Z |",
  "| Apple | 3500 | AAPL | 10 | 50 | -0.5 | USD | 7 | 40 | 2026-11-02T00:00:00Z |",
  "",
  "# Recurring Expenses",
  "",
  "| Name | Amount | Category | Frequency | StartDate | EndDate | Note |",
  "|------|--------|----------|-----------|-----------|---------|------|",
  "| iCloud | 6 | 订阅 | monthly | 2026-01-10 | | |",
  "",
  "# Unknown Section",
  "",
  "| Whatever |",
  "|----------|",
  "| ignored |",
  "",
].join("\n");

test("MiscMarkdownParser reads holdings, cost price and recurring rules", () => {
  const data = MiscMarkdownParser.parse(MISC_MD);

  assert.equal(data.stockHoldings.length, 2);
  assert.equal(data.stockHoldings[0].symbol, "600519");
  assert.equal(data.stockHoldings[0].costPrice, 80);
  assert.equal(data.stockHoldings[1].currency, "USD");
  assert.equal(data.stockHoldings[1].fxRate, 7);

  assert.equal(data.recurringExpenses.length, 1);
  assert.equal(data.recurringExpenses[0].frequency, "monthly");
  assert.equal(data.recurringExpenses[0].endDate, undefined);
});

test("unknown Misc sections are ignored", () => {
  const data = MiscMarkdownParser.parse(MISC_MD);
  assert.equal(data.stockHoldings.length, 2);
  assert.equal(data.indexSignal, undefined);
  assert.equal(data.dividendYields, undefined);
});

test("MiscMarkdownSerializer writes a heading per populated section", () => {
  const parsed = MiscMarkdownSerializer.serialize(MiscMarkdownParser.parse(MISC_MD));
  assert.ok(parsed.includes("# Stock Holdings"));
  assert.ok(parsed.includes("# Recurring Expenses"));
  // Empty caches are omitted rather than written as empty tables
  assert.ok(!parsed.includes("# Index Signal"));

  const full = MiscMarkdownSerializer.serialize({
    stockHoldings: [],
    recurringExpenses: [
      {
        name: "iCloud",
        amount: 6,
        category: "订阅",
        frequency: "monthly",
        startDate: "2026-01-10",
      },
    ],
    indexSignal: {
      indexCode: "930955",
      indexName: "红利低波100",
      tradeDate: "2026-11-20",
      close: 11751.36,
      ma250: 11688.2,
      deviation: 0.54,
      zone: "hold",
      updatedAt: "2026-11-23T05:08:10.000Z",
    },
    dividendYields: [
      {
        name: "茅台",
        symbol: "600519",
        divType: "annual",
        annualPeriod: "2025-12-31",
        ttm: 52,
        price: 1290.88,
        yieldPct: 4.03,
        pending: false,
        updatedAt: "2026-11-23T05:08:10.000Z",
      },
    ],
    etfPremiums: [
      {
        code: "159941",
        name: "纳指ETF",
        price: 1.2,
        premium: 1.1,
        fee: 1,
        scale: 100,
        updatedAt: "2026-11-23T05:08:10.000Z",
      },
    ],
  });
  for (const heading of [
    "# Stock Holdings",
    "# Recurring Expenses",
    "# Index Signal",
    "# Dividend Yields",
    "# ETF Premiums",
  ]) {
    assert.ok(full.includes(heading), `missing ${heading}`);
  }
});

test("MiscMarkdownSerializer orders holdings by CNY market value", () => {
  const text = MiscMarkdownSerializer.serialize(MiscMarkdownParser.parse(MISC_MD));
  // Apple: 10 × 50 USD × 7 = 3500 CNY; 茅台: 1 × 100 CNY
  assert.ok(text.indexOf("Apple") < text.indexOf("茅台"));
});

test("Misc Markdown round-trips without losing data", () => {
  // The serializer re-sorts holdings by CNY value, so compare as sets.
  const normalize = (data) => ({
    stockHoldings: [...data.stockHoldings]
      .map(({ id, ...rest }) => rest)
      .sort((a, b) => a.symbol.localeCompare(b.symbol)),
    recurringExpenses: data.recurringExpenses.map(({ id, ...rest }) => rest),
    indexSignal: data.indexSignal,
    dividendYields: data.dividendYields,
    etfPremiums: data.etfPremiums,
  });

  const once = MiscMarkdownParser.parse(MISC_MD);
  const twice = MiscMarkdownParser.parse(MiscMarkdownSerializer.serialize(once));

  assert.deepEqual(normalize(twice), normalize(once));
});

import test from "node:test";
import assert from "node:assert/strict";

const bundle = await import(process.env.MARKET_BUNDLE);
const { marketPrefixFor, resolveSymbol, toTencentCode } = bundle;

test("marketPrefixFor maps every covered segment", () => {
  const cases = {
    "600519": "sh", // 沪市主板
    "688981": "sh", // 科创板
    "510300": "sh", // 沪市 ETF
    "588000": "sh", // 科创 ETF
    "900901": "sh", // 沪市 B 股
    "204001": "sh", // 上交所质押式回购（3 位优先）
    "205001": "sh", // 上交所报价回购
    "000858": "sz", // 深市主板
    "002594": "sz",
    "300750": "sz", // 创业板
    "159952": "sz", // 深市 ETF（历史踩坑点）
    "123456": "sz", // 深市可转债
    "399001": "sz", // 深证指数
    "200002": "sz", // 深市 B 股
    "430047": "bj", // 北交所
    "830799": "bj",
    "870199": "bj",
    "920819": "bj",
  };

  for (const [code, prefix] of Object.entries(cases)) {
    assert.equal(marketPrefixFor(code), prefix, code);
  }
});

test("marketPrefixFor rejects anything that is not six digits", () => {
  for (const code of ["", "60051", "6005190", "60051A", "sh600519", " 600519 "]) {
    assert.equal(marketPrefixFor(code), null, code);
  }
});

test("marketPrefixFor falls back to sh for unknown segments", () => {
  assert.equal(marketPrefixFor("990001"), "sh");
});

test("resolveSymbol maps A-shares, HK and US tickers", () => {
  assert.deepEqual(resolveSymbol("600519"), { code: "sh600519", currency: "CNY" });
  assert.deepEqual(resolveSymbol("000858"), { code: "sz000858", currency: "CNY" });
  assert.deepEqual(resolveSymbol("430047"), { code: "bj430047", currency: "CNY" });
  assert.deepEqual(resolveSymbol("00700"), { code: "hk00700", currency: "HKD" });
  assert.deepEqual(resolveSymbol("AAPL"), { code: "usAAPL", currency: "USD" });
  assert.deepEqual(resolveSymbol("BRK.B"), { code: "usBRK.B", currency: "USD" });
});

test("resolveSymbol trims and upper-cases its input", () => {
  assert.deepEqual(resolveSymbol("  aapl  "), {
    code: "usAAPL",
    currency: "USD",
  });
  assert.deepEqual(resolveSymbol(" 600519 "), {
    code: "sh600519",
    currency: "CNY",
  });
});

test("resolveSymbol rejects empty, wrong-length numeric and malformed input", () => {
  for (const symbol of ["", "   ", "007", "0070000", "60A519", "-AAPL", "AAPL US"]) {
    assert.equal(resolveSymbol(symbol), null, JSON.stringify(symbol));
  }
});

test("toTencentCode is the legacy shorthand for resolveSymbol().code", () => {
  assert.equal(toTencentCode("600519"), "sh600519");
  assert.equal(toTencentCode("0700"), null); // 4 digits is not a valid market code
  assert.equal(toTencentCode("AAPL"), "usAAPL");
});

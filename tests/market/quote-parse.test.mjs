import test from "node:test";
import assert from "node:assert/strict";

const bundle = await import(process.env.MARKET_BUNDLE);
const { parseQuotePayload } = bundle;

/**
 * Build one Tencent quote line. Fields: [1] name, [3] price, [32] change%.
 * Stock lines carry ~80 fields; FX lines only ~22.
 */
function quoteLine(code, fields = {}, count = 80) {
  const cells = Array.from({ length: count }, () => "0");
  cells[1] = fields.name ?? "招商银行";
  cells[3] = String(fields.price ?? 40.86);
  if (count > 32) cells[32] = String(fields.change ?? 1.25);
  return `v_${code}="${cells.join("~")}";`;
}

function fxLine(code = "whUSDCNY", rate = 7.2) {
  return quoteLine(code, { name: "美元人民币", price: rate }, 22);
}

test("parses a stock line into code, name, price and change percent", () => {
  const { quotes } = parseQuotePayload(quoteLine("sh600036"));

  assert.deepEqual(quotes, [
    { code: "sh600036", name: "招商银行", price: 40.86, changePercent: 1.25 },
  ]);
});

test("keeps multiple stock lines in response order", () => {
  const text = [
    quoteLine("sh600036"),
    quoteLine("sz000858", { name: "五粮液", price: 71.16, change: -0.68 }),
  ].join("\n");

  const { quotes } = parseQuotePayload(text);
  assert.deepEqual(
    quotes.map((q) => [q.code, q.name, q.price, q.changePercent]),
    [
      ["sh600036", "招商银行", 40.86, 1.25],
      ["sz000858", "五粮液", 71.16, -0.68],
    ],
  );
});

test("classifies declared FX codes separately from stocks", () => {
  const text = `${fxLine("whUSDCNY", 7.2)}\n${fxLine("whHKDCNY", 0.92)}\n${quoteLine("sh600036")}`;
  const { quotes, fxRates } = parseQuotePayload(
    text,
    new Set(["whUSDCNY", "whHKDCNY"]),
  );

  assert.equal(quotes.length, 1);
  assert.equal(fxRates.get("whUSDCNY"), 7.2);
  assert.equal(fxRates.get("whHKDCNY"), 0.92);
});

test("an undeclared short line is dropped, not mistaken for a stock", () => {
  const { quotes, fxRates } = parseQuotePayload(fxLine());

  assert.deepEqual(quotes, []);
  assert.equal(fxRates.size, 0);
});

test("drops lines with fewer than four fields", () => {
  const text = `v_sh600036="1~招商银行";`;
  assert.deepEqual(parseQuotePayload(text).quotes, []);
});

test("drops lines with an empty name, non-positive or unparsable price", () => {
  assert.deepEqual(parseQuotePayload(quoteLine("sh600036", { name: " " })).quotes, []);
  assert.deepEqual(parseQuotePayload(quoteLine("sh600036", { price: 0 })).quotes, []);
  assert.deepEqual(parseQuotePayload(quoteLine("sh600036", { price: -1 })).quotes, []);
  assert.deepEqual(
    parseQuotePayload(quoteLine("sh600036", { price: "abc" })).quotes,
    [],
  );
});

test("an unparsable change percent becomes 0", () => {
  const text = quoteLine("sh600036", { change: "—" });
  const { quotes } = parseQuotePayload(text);
  assert.equal(quotes[0].changePercent, 0);
});

test("ignores unrelated text around the quote lines", () => {
  const text = `/* noise */\n${quoteLine("sh600036")}\ntrailing`;
  assert.equal(parseQuotePayload(text).quotes.length, 1);
});

test("an empty payload yields no quotes and no rates", () => {
  const { quotes, fxRates } = parseQuotePayload("");
  assert.deepEqual(quotes, []);
  assert.equal(fxRates.size, 0);
});

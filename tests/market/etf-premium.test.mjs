import test from "node:test";
import assert from "node:assert/strict";

const bundle = await import(process.env.MARKET_BUNDLE);
const {
  parseEtfPremiumPayload,
  ETF_PREMIUM_LIST,
  ETF_PREMIUM_THRESHOLD,
} = bundle;

/**
 * Build one Tencent quote line. The parser needs ≥80 `~`-separated fields and
 * reads: [1] name, [3] price, [44] scale, [77] premium, [78] IOPV.
 */
function quoteLine(code, fields = {}) {
  const cells = Array.from({ length: 82 }, () => "0");
  cells[1] = fields.name ?? "纳指ETF";
  cells[3] = String(fields.price ?? 1.2);
  cells[44] = String(fields.scale ?? 100);
  cells[77] = String(fields.premium ?? 1.1);
  cells[78] = String(fields.iopv ?? 1.18);
  return `v_${code}="${cells.join("~")}";`;
}

test("parses rows, strips the market prefix and sorts by premium", () => {
  const text = [
    quoteLine("sz159941", { name: "纳指ETF", premium: 2.5 }),
    quoteLine("sh513100", { name: "纳指ETF国泰", premium: -0.5 }),
  ].join("\n");

  const rows = parseEtfPremiumPayload(text);

  assert.deepEqual(
    rows.map((r) => [r.code, r.name, r.premium]),
    [
      ["513100", "纳指ETF国泰", -0.5],
      ["159941", "纳指ETF", 2.5],
    ],
  );
});

test("looks the management fee up in the tracked list", () => {
  const tracked = ETF_PREMIUM_LIST[0];
  const rows = parseEtfPremiumPayload(
    quoteLine(`sz${tracked.code}`, { premium: 1 }),
  );

  assert.equal(rows[0].fee, tracked.fee);
});

test("unknown codes get a zero fee instead of being dropped", () => {
  const rows = parseEtfPremiumPayload(quoteLine("sz000000", { premium: 1 }));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].fee, 0);
});

test("skips lines that are too short", () => {
  const short = `v_sz159941="${Array.from({ length: 10 }, () => "0").join("~")}";`;
  assert.deepEqual(parseEtfPremiumPayload(short), []);
});

test("skips stock lines without an IOPV field", () => {
  const text = quoteLine("sz159941", { iopv: "—" });
  assert.deepEqual(parseEtfPremiumPayload(text), []);
});

test("skips rows with a non-positive price", () => {
  assert.deepEqual(parseEtfPremiumPayload(quoteLine("sz159941", { price: 0 })), []);
});

test("skips rows without a name", () => {
  assert.deepEqual(
    parseEtfPremiumPayload(quoteLine("sz159941", { name: "" })),
    [],
  );
});

test("an empty payload yields no rows", () => {
  assert.deepEqual(parseEtfPremiumPayload(""), []);
});

test("the low-premium threshold is 3%", () => {
  assert.equal(ETF_PREMIUM_THRESHOLD, 3);
});

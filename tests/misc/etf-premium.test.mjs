import test from "node:test";
import assert from "node:assert/strict";

const misc = await import(process.env.MISC_BUNDLE);
const { ETF_PREMIUM_WARN_PCT, findEtfPremium, isPremiumHigh } = misc;

const rows = [
  { code: "513500", name: "标普500ETF", price: 2.1, premium: 6.4, fee: 0.8, scale: 120, updatedAt: "2026-11-26T08:00:00.000Z" },
  { code: "513100", name: "纳指ETF", price: 1.5, premium: -0.2, fee: 0.8, scale: 90, updatedAt: "2026-11-26T08:00:00.000Z" },
];

test("matches codes with sh/sz prefixes and mixed case", () => {
  assert.equal(findEtfPremium(rows, "513500")?.name, "标普500ETF");
  assert.equal(findEtfPremium(rows, "sh513500")?.code, "513500");
  assert.equal(findEtfPremium(rows, "SH513100")?.code, "513100");
  assert.equal(findEtfPremium(rows, " 513100 ")?.code, "513100");
});

test("returns undefined for unmonitored symbols and empty caches", () => {
  assert.equal(findEtfPremium(rows, "VOO"), undefined);
  assert.equal(findEtfPremium([], "513500"), undefined);
  assert.equal(findEtfPremium(undefined, "513500"), undefined);
});

test("warns only above the premium line", () => {
  assert.equal(ETF_PREMIUM_WARN_PCT, 3);
  assert.equal(isPremiumHigh(findEtfPremium(rows, "513500")), true);
  assert.equal(isPremiumHigh(findEtfPremium(rows, "513100")), false);
  assert.equal(isPremiumHigh(undefined), false);
  assert.equal(isPremiumHigh({ ...rows[0], premium: 3 }), false);
});

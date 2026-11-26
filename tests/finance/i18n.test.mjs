import test from "node:test";
import assert from "node:assert/strict";

const bundle = await import(process.env.FINANCE_BUNDLE);
const { t, setLocale, getLocale } = bundle;

test("defaults to English", () => {
  assert.equal(getLocale(), "en");
  assert.equal(t("tab.home"), "Home");
});

test("setLocale switches the whole dictionary", () => {
  setLocale("zh");
  assert.equal(getLocale(), "zh");
  assert.equal(t("tab.home"), "主页");
  assert.notEqual(t("tab.home"), "Home");
});

test("interpolates every occurrence of a placeholder", () => {
  setLocale("en");
  const text = t("modal.snapshot.saved", { month: "2026-11" });
  assert.match(text, /2026-11/);
  assert.ok(!text.includes("{month}"));

  const zh = t("modal.snapshot.invalidAmount", { category: "股票" });
  assert.match(zh, /股票/);
  assert.ok(!zh.includes("{category}"));
});

test("repeated placeholders are all substituted", () => {
  setLocale("en");
  const text = t("modal.recurring.invalidEndDate");
  assert.ok(!text.includes("{"));
});

test("an unknown key falls back to the key itself", () => {
  setLocale("en");
  assert.equal(t("totally.unknown.key"), "totally.unknown.key");
});

test("params values are stringified", () => {
  setLocale("en");
  const text = t("modal.snapshot.saved", { month: 202611 });
  assert.match(text, /202611/);
});

import test from "node:test";
import assert from "node:assert/strict";

const bundle = await import(process.env.MISC_BUNDLE);
const { nextTabIndex, tabDomId, tabPanelDomId } = bundle;

test("builds matching tab and panel ids from one prefix", () => {
  assert.equal(tabDomId("finance-r1", "assets"), "finance-r1-tab-assets");
  assert.equal(
    tabPanelDomId("finance-r1", "assets"),
    "finance-r1-panel-assets",
  );
  assert.notEqual(
    tabDomId("finance-r1", "assets"),
    tabDomId("finance-r2", "assets"),
  );
});

test("wraps horizontal arrow navigation in both directions", () => {
  assert.equal(nextTabIndex("ArrowRight", 0, 3, "horizontal"), 1);
  assert.equal(nextTabIndex("ArrowRight", 2, 3, "horizontal"), 0);
  assert.equal(nextTabIndex("ArrowLeft", 0, 3, "horizontal"), 2);
  assert.equal(nextTabIndex("ArrowLeft", 1, 3, "horizontal"), 0);
});

test("wraps vertical arrow navigation in both directions", () => {
  assert.equal(nextTabIndex("ArrowDown", 0, 3, "vertical"), 1);
  assert.equal(nextTabIndex("ArrowDown", 2, 3, "vertical"), 0);
  assert.equal(nextTabIndex("ArrowUp", 0, 3, "vertical"), 2);
  assert.equal(nextTabIndex("ArrowUp", 1, 3, "vertical"), 0);
});

test("Home and End jump to the first and last tab", () => {
  assert.equal(nextTabIndex("Home", 2, 3, "horizontal"), 0);
  assert.equal(nextTabIndex("End", 0, 3, "horizontal"), 2);
  assert.equal(nextTabIndex("Home", 1, 3, "vertical"), 0);
  assert.equal(nextTabIndex("End", 1, 3, "vertical"), 2);
});

test("ignores arrows that do not match the tablist orientation", () => {
  assert.equal(nextTabIndex("ArrowUp", 0, 3, "horizontal"), null);
  assert.equal(nextTabIndex("ArrowDown", 0, 3, "horizontal"), null);
  assert.equal(nextTabIndex("ArrowLeft", 0, 3, "vertical"), null);
  assert.equal(nextTabIndex("ArrowRight", 0, 3, "vertical"), null);
});

test("ignores unrelated keys", () => {
  assert.equal(nextTabIndex("Enter", 0, 3, "horizontal"), null);
  assert.equal(nextTabIndex(" ", 0, 3, "vertical"), null);
  assert.equal(nextTabIndex("PageDown", 0, 3, "horizontal"), null);
});

test("returns null for invalid indexes and empty tablists", () => {
  assert.equal(nextTabIndex("ArrowRight", -1, 3, "horizontal"), null);
  assert.equal(nextTabIndex("ArrowRight", 3, 3, "horizontal"), null);
  assert.equal(nextTabIndex("Home", 0, 0, "horizontal"), null);
});

test("keeps the current index when there is only one tab", () => {
  assert.equal(nextTabIndex("ArrowRight", 0, 1, "horizontal"), 0);
  assert.equal(nextTabIndex("ArrowUp", 0, 1, "vertical"), 0);
  assert.equal(nextTabIndex("Home", 0, 1, "horizontal"), 0);
  assert.equal(nextTabIndex("End", 0, 1, "horizontal"), 0);
});

import test from "node:test";
import assert from "node:assert/strict";
import { makePlan, makeStage } from "./helpers.mjs";

const acc = await import(process.env.ACC_BUNDLE);
const {
  computeTriggerPrice,
  buildStageViews,
  budgetCheck,
  nextAction,
  derivePlanStatus,
  planProgressPct,
  resolveFxRate,
  toListRow,
  filterPlanRows,
  sortPlanRows,
  sumPlanBudgetsInCny,
} = acc;

test("trigger price is anchored to the reference price and never drifts", () => {
  const stage = makeStage({ order: 1, anchorPrice: 1500, dropPct: 8 });
  assert.equal(computeTriggerPrice(stage), 1380);

  const plan = makePlan({ referencePrice: 1500, stages: [stage] });
  assert.equal(buildStageViews(plan)[0].triggerPrice, 1380);
  assert.equal(computeTriggerPrice(plan.stages[0]), 1380);
});

test("trigger mode switch keeps both parameters and is reversible", () => {
  const { applyTriggerMode } = acc;
  const original = [makeStage({ order: 1, anchorPrice: 100, dropPct: 8 })];
  const asTarget = applyTriggerMode(original, "target");
  assert.equal(asTarget[0].triggerMode, "target");
  assert.equal(asTarget[0].targetPrice, 92);

  const backToDrop = applyTriggerMode(asTarget, "drop");
  assert.equal(backToDrop[0].triggerMode, "drop");
  assert.equal(backToDrop[0].dropPct, 8);
});

test("budget check: over-allocated, exact, and deliberately unallocated", () => {
  const base = { totalBudgetCents: 1000000, reserveRatio: 20 };
  const over = budgetCheck(
    makePlan({
      ...base,
      stages: [makeStage({ order: 1, plannedCents: 400000 }), makeStage({ order: 2, plannedCents: 500000 })],
    }),
  );
  assert.equal(over.reservedCents, 200000);
  assert.equal(over.deployableCents, 800000);
  assert.equal(over.allocatedCents, 900000);
  assert.equal(over.unallocatedCents, -100000);
  assert.equal(over.overAllocated, true);

  const exact = budgetCheck(
    makePlan({
      ...base,
      stages: [makeStage({ order: 1, plannedCents: 400000 }), makeStage({ order: 2, plannedCents: 400000 })],
    }),
  );
  assert.equal(exact.overAllocated, false);

  const slack = budgetCheck(makePlan({ ...base, stages: [makeStage({ order: 1, plannedCents: 100000 })] }));
  assert.equal(slack.overAllocated, false);
  assert.equal(slack.unallocatedCents, 700000);
  assert.equal(Math.round(slack.stageRatios[0] * 100) / 100, 12.5);
});

test("stage status only follows manual marks, in a fixed precedence", () => {
  const plan = makePlan({
    stages: [
      makeStage({ order: 1 }),
      makeStage({ order: 2, confirmedAt: "2026-02-01" }),
      makeStage({ order: 3, skippedAt: "2026-02-01", confirmedAt: "2026-01-01" }),
      makeStage({ order: 4, skippedAt: "2026-02-01", voidedAt: "2026-02-02" }),
    ],
  });
  const views = buildStageViews(plan);
  assert.deepEqual(
    views.map((view) => view.status),
    ["pending", "completed", "skipped", "voided"],
  );
});

test("next action skips settled stages and honours the right-side ordering rule", () => {
  const plan = makePlan({
    totalBudgetCents: 3000000,
    stages: [
      makeStage({ order: 1, plannedCents: 1000000, confirmedAt: "2026-02-01" }),
      makeStage({ order: 2, plannedCents: 1000000 }),
      makeStage({
        order: 3,
        kind: "right",
        triggerMode: "target",
        targetPrice: 120,
        plannedCents: 1000000,
      }),
    ],
  });
  const next = nextAction(plan);
  assert.equal(next.stageOrder, 2);
  assert.equal(next.triggerPrice, 92);
  assert.equal(next.needsManualConfirm, false);

  // 右侧确认排在左侧全部了结之后
  plan.stages[1].skippedAt = "2026-02-01";
  const rightNext = nextAction(plan);
  assert.equal(rightNext.stageOrder, 3);
  assert.equal(rightNext.needsManualConfirm, true);

  plan.stages[2].confirmedAt = "2026-02-02";
  assert.equal(nextAction(plan), null);
});

test("plan progress only counts completed planned amounts", () => {
  const plan = makePlan({
    stages: [
      makeStage({ order: 1, plannedCents: 1000000, confirmedAt: "2026-02-01" }),
      makeStage({ order: 2, plannedCents: 1000000 }),
    ],
  });
  const views = buildStageViews(plan);
  assert.equal(planProgressPct(views), 50);
  assert.equal(derivePlanStatus(plan, views), "active");

  // 跳过的阶段从分母里剔除，剩下的全部完成 → 100%
  plan.stages[1].skippedAt = "2026-02-02";
  const settled = buildStageViews(plan);
  assert.equal(planProgressPct(settled), 100);
  assert.equal(derivePlanStatus(plan, settled), "completed");
});

test("an untouched plan is pending, and archive wins over everything", () => {
  const plan = makePlan({ stages: [makeStage({ order: 1 })] });
  assert.equal(derivePlanStatus(plan, buildStageViews(plan)), "pending");

  plan.archivedAt = "2026-03-01";
  assert.equal(derivePlanStatus(plan, buildStageViews(plan)), "archived");
});

test("fx rate resolution falls back in the documented order", () => {
  const plan = makePlan({ currency: "USD", symbol: "AAPL", fxRateOverride: 7.5 });
  const holdings = [{ symbol: "AAPL", currency: "USD", fxRate: 7.2 }];
  assert.equal(resolveFxRate(plan, holdings, { USD: 7.1 }), 7.5);

  plan.fxRateOverride = undefined;
  assert.equal(resolveFxRate(plan, holdings, { USD: 7.1 }), 7.2);

  assert.equal(resolveFxRate(plan, [], { USD: 7.1 }), 7.1);
  assert.equal(resolveFxRate(makePlan({ currency: "CNY" }), [], {}), 1);
});

test("list rows can be filtered, sorted and summed across currencies", () => {
  const early = makePlan({
    id: "a",
    symbol: "AAA",
    totalBudgetCents: 1000000,
    stages: [makeStage({ order: 1, plannedCents: 1000000, confirmedAt: "2026-02-01" })],
  });
  const late = makePlan({
    id: "b",
    symbol: "BBB",
    market: "US",
    currency: "USD",
    totalBudgetCents: 2000000,
    updatedAt: "2026-01-02T00:00:00.000Z",
    stages: [makeStage({ order: 1, plannedCents: 2000000 })],
  });

  const rows = [toListRow(early, 1), toListRow(late, 7.1)];
  assert.equal(filterPlanRows(rows, { market: "US", assetType: "all", status: "all" }).length, 1);
  assert.equal(filterPlanRows(rows, { market: "all", assetType: "all", status: "all" }).length, 2);

  const byProgress = sortPlanRows(rows, "progress", "desc");
  assert.equal(byProgress[0].plan.id, "a");

  assert.equal(sortPlanRows(rows, "updatedAt", "asc")[0].plan.id, "a");
  assert.equal(sortPlanRows(rows, "updatedAt", "desc")[0].plan.id, "b");

  // 跨币种汇总必须先折算，不能直接把美元分和人民币分相加
  assert.equal(sumPlanBudgetsInCny(rows), 1000000 + Math.round(2000000 * 7.1));
});

test("empty plan degrades gracefully", () => {
  const plan = makePlan({ stages: [] });
  const views = buildStageViews(plan);
  assert.deepEqual(views, []);
  assert.equal(nextAction(plan), null);
  assert.equal(budgetCheck(plan).allocatedCents, 0);
  assert.equal(derivePlanStatus(plan, views), "pending");
  assert.equal(planProgressPct(views), 0);
});

import test from "node:test";
import assert from "node:assert/strict";

const acc = await import(process.env.ACC_BUNDLE);
const {
  buildTemplateStages,
  defaultPresetForAssetType,
  deployableCents,
  computeTriggerPrice,
} = acc;

test("legacy dividend preset is unchanged: six stages with right-side confirm", () => {
  const stages = buildTemplateStages(12500000, 1500);
  assert.equal(stages.length, 6);
  assert.deepEqual(
    stages.map((stage) => stage.plannedCents),
    [1000000, 1500000, 2000000, 2500000, 2500000, 3000000],
  );
  assert.deepEqual(
    stages.map((stage) => stage.kind),
    ["first", "left", "left", "left", "left", "right"],
  );
  assert.equal(stages[5].requiresConfirm, true);
  assert.equal(computeTriggerPrice(stages[5]), 1560);
});

test("broad preset is front-loaded and has no right-side confirm", () => {
  const stages = buildTemplateStages(12500000, 1500, "broad");
  assert.equal(stages.length, 5);
  assert.deepEqual(
    stages.map((stage) => stage.dropPct),
    [0, 6, 12, 18, 25],
  );
  assert.deepEqual(
    stages.map((stage) => stage.kind),
    ["first", "left", "left", "left", "left"],
  );
  assert.deepEqual(
    stages.map((stage) => stage.plannedCents),
    [5625000, 1875000, 1875000, 1875000, 1250000],
  );
  assert.equal(stages.reduce((sum, stage) => sum + stage.plannedCents, 0), 12500000);
  assert.equal(stages.every((stage) => stage.anchorPrice === 1500), true);
  assert.equal(computeTriggerPrice(stages[1]), 1410);
  assert.equal(computeTriggerPrice(stages[3]), 1230);
  assert.equal(computeTriggerPrice(stages[4]), 1125);
});

test("broad preset scales with the deployable budget and keeps the cent total exact", () => {
  const budget = 100001; // 奇数分：验证残差进了最后一档
  const stages = buildTemplateStages(budget, 3.14, "broad");
  assert.equal(stages.reduce((sum, stage) => sum + stage.plannedCents, 0), budget);
  assert.equal(stages[0].plannedCents, Math.round((budget * 45) / 100));
  assert.equal(stages[4].plannedCents, budget - stages.slice(0, 4).reduce((sum, s) => sum + s.plannedCents, 0));
});

test("a zero budget produces zero stages instead of a phantom 125k plan", () => {
  const stages = buildTemplateStages(0, 1500, "broad");
  assert.equal(stages.every((stage) => stage.plannedCents === 0), true);
});

test("default preset follows the asset type", () => {
  assert.equal(defaultPresetForAssetType("etf"), "broad");
  assert.equal(defaultPresetForAssetType("fund"), "broad");
  assert.equal(defaultPresetForAssetType("stock"), "dividend");
  assert.equal(defaultPresetForAssetType("bond"), "broad");
  assert.equal(defaultPresetForAssetType("other"), "broad");
});

test("reserve ratio is deducted before the template is applied", () => {
  const deployable = deployableCents(12500000, 20);
  assert.equal(deployable, 10000000);
  const stages = buildTemplateStages(deployable, 1000, "broad");
  assert.equal(stages.reduce((sum, stage) => sum + stage.plannedCents, 0), deployable);
});

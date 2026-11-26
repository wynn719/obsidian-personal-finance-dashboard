import test from "node:test";
import assert from "node:assert/strict";

const bundle = await import(process.env.MISC_BUNDLE);
const { runCommand, ok, fail, t } = bundle;

const notices = globalThis.__FD_NOTICES__;

function reset() {
  notices.length = 0;
}

test("runCommand shows the success notice and resolves true", async () => {
  reset();
  const saved = await runCommand(ok(undefined, { key: "modal.dividend.saved" }));

  assert.equal(saved, true);
  assert.deepEqual(notices, [t("modal.dividend.saved")]);
});

test("runCommand shows the failure notice and resolves false", async () => {
  reset();
  const saved = await runCommand(fail("modal.common.saveFailed"));

  assert.equal(saved, false);
  assert.deepEqual(notices, [t("modal.common.saveFailed")]);
});

test("runCommand forwards interpolation params", async () => {
  reset();
  await runCommand(
    fail("modal.common.deletePartial", { month: "2026-11" }),
  );

  assert.equal(notices.length, 1);
  assert.match(notices[0], /2026-11/);
  assert.ok(!notices[0].includes("{month}"));
});

test("runCommand stays silent when a success carries no notice", async () => {
  reset();
  const saved = await runCommand(ok(undefined));

  assert.equal(saved, true);
  assert.deepEqual(notices, []);
});

test("runCommand accepts an already-resolved result", async () => {
  reset();
  assert.equal(await runCommand(ok(1)), true);
  assert.deepEqual(notices, []);
});

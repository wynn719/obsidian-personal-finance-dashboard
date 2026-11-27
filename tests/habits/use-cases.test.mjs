import test from "node:test";
import assert from "node:assert/strict";

const bundle = await import(process.env.HABIT_BUNDLE);
const { addHabitActivity, removeHabitActivity, toggleHabit } = bundle;

/** 内存版 HabitPort：record 与 store 同形，便于断言 */
function fakeStore(activities = ["健身"], logs = []) {
  const data = { activities: [...activities], logs: [...logs] };
  return {
    data,
    getData: () => data,
    async toggle(date, activity) {
      const index = data.logs.findIndex(
        (log) => log.date === date && log.activity === activity,
      );
      if (index >= 0) data.logs.splice(index, 1);
      else data.logs.push({ date, activity });
    },
    async addActivity(name) {
      data.activities.push(name);
    },
    async removeActivity(name) {
      data.activities = data.activities.filter((item) => item !== name);
      data.logs = data.logs.filter((log) => log.activity !== name);
    },
  };
}

test("打卡与取消打卡都会写回", async () => {
  const store = fakeStore();
  const first = await toggleHabit(store, "2026-11-26", "健身");
  assert.equal(first.ok, true);
  assert.equal(first.value, true);
  assert.equal(store.data.logs.length, 1);

  const second = await toggleHabit(store, "2026-11-26", "健身");
  assert.equal(second.value, false);
  assert.equal(store.data.logs.length, 0);
});

test("日期非法时拒绝写入", async () => {
  const store = fakeStore();
  const result = await toggleHabit(store, "2026-02-30", "健身");
  assert.equal(result.ok, false);
  assert.equal(result.error.key, "modal.habit.invalidDate");
  assert.equal(store.data.logs.length, 0);
});

test("条目为空或重复时拒绝", async () => {
  const store = fakeStore();
  const empty = await addHabitActivity(store, "   ");
  assert.equal(empty.ok, false);
  assert.equal(empty.error.key, "modal.habit.invalidName");

  const duplicate = await addHabitActivity(store, " 健身 ");
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.error.key, "modal.habit.duplicate");
});

test("新增条目会 trim 并带成功提示", async () => {
  const store = fakeStore();
  const result = await addHabitActivity(store, " 游泳 ");
  assert.equal(result.ok, true);
  assert.equal(result.value, "游泳");
  assert.equal(result.notice.key, "modal.habit.added");
  assert.deepEqual(store.data.activities, ["健身", "游泳"]);
});

test("删除条目连带清掉历史打卡", async () => {
  const store = fakeStore(["健身", "游泳"], [
    { date: "2026-11-25", activity: "健身" },
    { date: "2026-11-26", activity: "游泳" },
  ]);
  const result = await removeHabitActivity(store, "游泳");
  assert.equal(result.ok, true);
  assert.deepEqual(store.data.activities, ["健身"]);
  assert.deepEqual(store.data.logs, [{ date: "2026-11-25", activity: "健身" }]);
});

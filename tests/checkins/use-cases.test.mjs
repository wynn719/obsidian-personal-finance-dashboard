import test from "node:test";
import assert from "node:assert/strict";

const bundle = await import(process.env.CHECKIN_BUNDLE);
const {
  addCheckinItem,
  addCheckinLog,
  removeCheckinItem,
  toggleCheckin,
} = bundle;

/** 内存版 CheckinPort：record 与 store 同形，便于断言 */
function fakeStore(items = ["跑步"], logs = []) {
  const data = {
    items: [...items],
    logs: logs.map((log) => ({ ...log })),
    extraSections: [],
  };
  return {
    data,
    getData: () => data,
    async toggle(date, label) {
      const index = data.logs.findIndex(
        (log) => log.date === date && log.label === label,
      );
      if (index >= 0) data.logs.splice(index, 1);
      else data.logs.push({ date, label });
    },
    async addLog(date, label) {
      if (data.logs.some((log) => log.date === date && log.label === label)) return;
      data.logs.push({ date, label });
    },
    async addItem(name) {
      data.items.push(name);
    },
    async removeItem(name) {
      data.items = data.items.filter((item) => item !== name);
    },
  };
}

test("打卡与取消记录都会写回", async () => {
  const store = fakeStore();
  const first = await toggleCheckin(store, "2026-11-26", "跑步");
  assert.equal(first.ok, true);
  assert.equal(first.value, true);
  assert.equal(store.data.logs.length, 1);

  const second = await toggleCheckin(store, "2026-11-26", "跑步");
  assert.equal(second.value, false);
  assert.equal(store.data.logs.length, 0);
});

test("快捷项之外的临时记录也能直接打卡", async () => {
  const store = fakeStore(["跑步"]);
  const result = await toggleCheckin(store, "2026-11-26", "看展");
  assert.equal(result.ok, true);
  assert.deepEqual(store.data.logs, [{ date: "2026-11-26", label: "看展" }]);
  assert.deepEqual(store.data.items, ["跑步"]);
});

test("日期非法时拒绝写入", async () => {
  const store = fakeStore();
  const result = await toggleCheckin(store, "2026-02-30", "跑步");
  assert.equal(result.ok, false);
  assert.equal(result.error.key, "modal.checkin.invalidDate");
  assert.equal(store.data.logs.length, 0);
});

test("名称不能为空，也不能包含表格分隔符或换行", async () => {
  const store = fakeStore();
  const empty = await addCheckinItem(store, "   ");
  assert.equal(empty.error.key, "modal.checkin.invalidName");

  const pipe = await addCheckinItem(store, "跑步|5km");
  assert.equal(pipe.error.key, "modal.checkin.invalidChars");

  const newline = await addCheckinLog(store, "2026-11-26", "跑步\n第二行");
  assert.equal(newline.error.key, "modal.checkin.invalidChars");
});

test("快捷项重复时拒绝", async () => {
  const store = fakeStore();
  const duplicate = await addCheckinItem(store, " 跑步 ");
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.error.key, "modal.checkin.duplicateItem");
});

test("新增快捷项会 trim 并带成功提示", async () => {
  const store = fakeStore();
  const result = await addCheckinItem(store, " 游泳 ");
  assert.equal(result.ok, true);
  assert.equal(result.value, "游泳");
  assert.equal(result.notice.key, "modal.checkin.itemAdded");
  assert.deepEqual(store.data.items, ["跑步", "游泳"]);
});

test("临时记录会 trim，且不会自动加进快捷项", async () => {
  const store = fakeStore();
  const result = await addCheckinLog(store, "2026-11-26", " 看展 ");
  assert.equal(result.ok, true);
  assert.equal(result.value, "看展");
  assert.deepEqual(store.data.logs, [{ date: "2026-11-26", label: "看展" }]);
  assert.deepEqual(store.data.items, ["跑步"]);
});

test("同一天重复记录同一件事时拒绝", async () => {
  const store = fakeStore(["跑步"], [{ date: "2026-11-26", label: "跑步" }]);
  const result = await addCheckinLog(store, "2026-11-26", "跑步");
  assert.equal(result.ok, false);
  assert.equal(result.error.key, "modal.checkin.alreadyLogged");
  assert.equal(store.data.logs.length, 1);
});

test("删除快捷项保留历史记录", async () => {
  const store = fakeStore(["跑步", "游泳"], [
    { date: "2026-11-25", label: "跑步" },
    { date: "2026-11-26", label: "游泳" },
  ]);
  const result = await removeCheckinItem(store, "游泳");
  assert.equal(result.ok, true);
  assert.equal(result.notice.key, "modal.checkin.itemRemoved");
  assert.deepEqual(store.data.items, ["跑步"]);
  assert.deepEqual(store.data.logs, [
    { date: "2026-11-25", label: "跑步" },
    { date: "2026-11-26", label: "游泳" },
  ]);
});

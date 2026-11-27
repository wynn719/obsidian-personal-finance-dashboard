import test from "node:test";
import assert from "node:assert/strict";

const bundle = await import(process.env.CHECKIN_BUNDLE);
const { CheckinStore } = bundle;

/** 内存 adapter：只实现 store 用到的方法 */
function memoryAdapter(files = {}) {
  const map = new Map(Object.entries(files));
  const dirs = new Set(["Finance"]);
  let failWrites = false;

  return {
    map,
    setFailWrites(value) {
      failWrites = value;
    },
    async exists(path) {
      return map.has(path) || dirs.has(path);
    },
    async read(path) {
      if (!map.has(path)) throw new Error(`missing: ${path}`);
      return map.get(path);
    },
    async write(path, data) {
      if (failWrites) throw new Error("disk full");
      map.set(path, data);
    },
    async mkdir(path) {
      dirs.add(path);
    },
    async rename(from, to) {
      if (!map.has(from)) throw new Error(`missing: ${from}`);
      map.set(to, map.get(from));
      map.delete(from);
    },
  };
}

function makeStore(adapter, path = "Finance/Checkins.md", legacy = "Finance/Habits.md") {
  const plugin = { app: { vault: { adapter } } };
  return new CheckinStore(plugin, path, legacy);
}

const LEGACY = [
  "# Activities",
  "",
  "| Name |",
  "|------|",
  "| 健身 |",
  "",
  "# Logs",
  "",
  "| Date | Activity |",
  "|------|----------|",
  "| 2026-11-26 | 健身 |",
  "",
].join("\n");

test("首次加载把 Habits.md 迁移成 Checkins.md", async () => {
  const adapter = memoryAdapter({ "Finance/Habits.md": LEGACY });
  const store = makeStore(adapter);

  await store.load();

  assert.deepEqual(store.getData().items, ["健身"]);
  assert.deepEqual(store.getData().logs, [{ date: "2026-11-26", label: "健身" }]);
  assert.equal(adapter.map.has("Finance/Habits.md"), false);
  assert.equal(adapter.map.get("Finance/Checkins.md"), LEGACY);
});

test("同名的普通笔记不会被误迁移", async () => {
  const adapter = memoryAdapter({ "Finance/Habits.md": "# Habits\n每天散步\n" });
  const store = makeStore(adapter);

  await store.load();

  assert.equal(adapter.map.has("Finance/Habits.md"), true);
  assert.equal(adapter.map.has("Finance/Checkins.md"), false);
  assert.deepEqual(store.getData().items, []);
  assert.deepEqual(store.getData().extraSections, []);
});

test("迁移失败时退回旧文件读取，不丢已有数据", async () => {
  const adapter = memoryAdapter({ "Finance/Habits.md": LEGACY });
  adapter.rename = async () => {
    throw new Error("rename not supported");
  };
  const store = makeStore(adapter);

  await store.load();

  assert.deepEqual(store.getData().items, ["健身"]);
  assert.equal(adapter.map.has("Finance/Habits.md"), true);
  assert.equal(adapter.map.has("Finance/Checkins.md"), false);
});

test("打卡写盘后重新加载能读回", async () => {
  const adapter = memoryAdapter();
  const store = makeStore(adapter);
  await store.load();

  await store.toggle("2026-11-27", "看展");

  const raw = adapter.map.get("Finance/Checkins.md");
  assert.match(raw, /# Items/);
  assert.match(raw, /\| 2026-11-27 \| 看展 \|/);

  const reloaded = makeStore(adapter);
  await reloaded.load();
  assert.deepEqual(reloaded.getData().logs, [{ date: "2026-11-27", label: "看展" }]);
});

test("删除快捷项不会删掉它的历史记录", async () => {
  const adapter = memoryAdapter();
  const store = makeStore(adapter);
  await store.load();

  await store.addItem("跑步");
  await store.toggle("2026-11-27", "跑步");
  await store.removeItem("跑步");

  assert.deepEqual(store.getData().items, []);
  assert.deepEqual(store.getData().logs, [{ date: "2026-11-27", label: "跑步" }]);
  assert.match(adapter.map.get("Finance/Checkins.md"), /\| 2026-11-27 \| 跑步 \|/);
});

test("重复 addLog 是幂等的", async () => {
  const adapter = memoryAdapter();
  const store = makeStore(adapter);
  await store.load();

  await store.addLog("2026-11-27", "看展");
  await store.addLog("2026-11-27", "看展");

  assert.equal(store.getData().logs.length, 1);
});

test("写盘失败时内存数据保持原样", async () => {
  const adapter = memoryAdapter();
  const store = makeStore(adapter);
  await store.load();

  adapter.setFailWrites(true);
  await assert.rejects(store.toggle("2026-11-27", "跑步"), /disk full/);
  assert.deepEqual(store.getData().logs, []);
});

import test from "node:test";
import assert from "node:assert/strict";

const bundle = await import(process.env.HABIT_BUNDLE);
const { HabitMarkdownParser, HabitMarkdownSerializer } = bundle;

const SAMPLE = [
  "# Activities",
  "",
  "| Name |",
  "|------|",
  "| 健身 |",
  "| 游泳 |",
  "",
  "# Logs",
  "",
  "| Date | Activity |",
  "|------|----------|",
  "| 2026-11-25 | 健身 |",
  "| 2026-11-26 | 健身 |",
  "| 2026-11-26 | 游泳 |",
  "",
].join("\n");

test("解析条目与打卡", () => {
  const data = HabitMarkdownParser.parse(SAMPLE);
  assert.deepEqual(data.activities, ["健身", "游泳"]);
  assert.equal(data.logs.length, 3);
  assert.deepEqual(data.logs[2], { date: "2026-11-26", activity: "游泳" });
});

test("序列化后再解析结果一致（幂等）", () => {
  const first = HabitMarkdownSerializer.serialize(
    HabitMarkdownParser.parse(SAMPLE),
  );
  const second = HabitMarkdownSerializer.serialize(
    HabitMarkdownParser.parse(first),
  );
  assert.equal(second, first);
});

test("条目列表写法兜底", () => {
  const data = HabitMarkdownParser.parse("# Activities\n- 健身\n- 跑步\n");
  assert.deepEqual(data.activities, ["健身", "跑步"]);
});

test("日期非法 / 缺列的行被丢弃，重复行去重", () => {
  const md = [
    "# Logs",
    "| Date | Activity |",
    "|------|----------|",
    "| 2026-11-26 | 健身 |",
    "| 2026-11-26 | 健身 |",
    "| 2026-13-40 | 游泳 |",
    "| 无日期 | 健身 |",
  ].join("\n");
  const data = HabitMarkdownParser.parse(md);
  assert.equal(data.logs.length, 1);
});

test("未知条目（已被删除）的打卡行读入后仍保留", () => {
  const md = [
    "# Activities",
    "| Name |",
    "|------|",
    "| 健身 |",
    "# Logs",
    "| Date | Activity |",
    "|------|----------|",
    "| 2026-11-24 | 攀岩 |",
  ].join("\n");
  const data = HabitMarkdownParser.parse(md);
  assert.deepEqual(data.logs, [{ date: "2026-11-24", activity: "攀岩" }]);
});

test("空文件解析为空数据", () => {
  const data = HabitMarkdownParser.parse("");
  assert.deepEqual(data.activities, []);
  assert.deepEqual(data.logs, []);
});

test("打卡按日期升序、同日按条目顺序写盘", () => {
  const raw = HabitMarkdownSerializer.serialize({
    activities: ["健身", "游泳"],
    logs: [
      { date: "2026-11-26", activity: "游泳" },
      { date: "2026-11-24", activity: "健身" },
      { date: "2026-11-26", activity: "健身" },
    ],
  });
  const dates = raw.split("\n").filter((line) => /^\| 2026-/.test(line));
  assert.deepEqual(dates, [
    "| 2026-11-24 | 健身 |",
    "| 2026-11-26 | 健身 |",
    "| 2026-11-26 | 游泳 |",
  ]);
});

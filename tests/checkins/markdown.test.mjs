import test from "node:test";
import assert from "node:assert/strict";

const bundle = await import(process.env.CHECKIN_BUNDLE);
const { CheckinMarkdownParser, CheckinMarkdownSerializer } = bundle;

const SAMPLE = [
  "# Items",
  "",
  "| Name |",
  "|------|",
  "| 跑步 |",
  "| 阅读 |",
  "",
  "# Logs",
  "",
  "| Date | Item |",
  "|------|------|",
  "| 2026-11-25 | 跑步 |",
  "| 2026-11-26 | 跑步 |",
  "| 2026-11-26 | 看展 |",
  "",
].join("\n");

test("解析快捷项与记录（含不常设的临时记录）", () => {
  const data = CheckinMarkdownParser.parse(SAMPLE);
  assert.deepEqual(data.items, ["跑步", "阅读"]);
  assert.equal(data.logs.length, 3);
  assert.deepEqual(data.logs[2], { date: "2026-11-26", label: "看展" });
});

test("旧版 Habits.md 的 Activities / Logs 仍可读", () => {
  const legacy = [
    "# Activities",
    "| Name |",
    "|------|",
    "| 健身 |",
    "# Logs",
    "| Date | Activity |",
    "|------|----------|",
    "| 2026-11-24 | 健身 |",
  ].join("\n");
  const data = CheckinMarkdownParser.parse(legacy);
  assert.deepEqual(data.items, ["健身"]);
  assert.deepEqual(data.logs, [{ date: "2026-11-24", label: "健身" }]);
});

test("旧版手写的中文标题也能识别", () => {
  const data = CheckinMarkdownParser.parse(
    "# 条目\n- 健身\n# 运动打卡\n| Date | Activity |\n|---|---|\n| 2026-11-24 | 健身 |\n",
  );
  assert.deepEqual(data.items, ["健身"]);
  assert.deepEqual(data.logs, [{ date: "2026-11-24", label: "健身" }]);
});

test("序列化后再解析结果一致（幂等）", () => {
  const first = CheckinMarkdownSerializer.serialize(
    CheckinMarkdownParser.parse(SAMPLE),
  );
  const second = CheckinMarkdownSerializer.serialize(
    CheckinMarkdownParser.parse(first),
  );
  assert.equal(second, first);
});

test("快捷项列表写法兜底", () => {
  const data = CheckinMarkdownParser.parse("# Items\n- 跑步\n- 阅读\n");
  assert.deepEqual(data.items, ["跑步", "阅读"]);
});

test("日期非法 / 缺列的行被丢弃，重复行去重", () => {
  const md = [
    "# Logs",
    "| Date | Item |",
    "|------|------|",
    "| 2026-11-26 | 跑步 |",
    "| 2026-11-26 | 跑步 |",
    "| 2026-13-40 | 游泳 |",
    "| 无日期 | 健身 |",
  ].join("\n");
  const data = CheckinMarkdownParser.parse(md);
  assert.equal(data.logs.length, 1);
});

test("未知区块原样保留，写回时不丢手写备注", () => {
  const md = `${SAMPLE}\n# Notes\n手写备注\n\n- 别删\n`;
  const data = CheckinMarkdownParser.parse(md);
  assert.equal(data.extraSections.length, 1);
  assert.equal(data.extraSections[0].title, "Notes");
  const raw = CheckinMarkdownSerializer.serialize(data);
  assert.match(raw, /# Notes\n手写备注\n\n- 别删/);
});

test("只有明确标题才当数据区块，Items to buy 不会被吃进快捷项", () => {
  const data = CheckinMarkdownParser.parse("# Items to buy\n- 牛奶\n");
  assert.deepEqual(data.items, []);
  assert.equal(data.extraSections[0].title, "Items to buy");
});

test("空文件解析为空数据", () => {
  const data = CheckinMarkdownParser.parse("");
  assert.deepEqual(data.items, []);
  assert.deepEqual(data.logs, []);
});

test("记录按日期升序、同日按快捷项顺序写盘", () => {
  const raw = CheckinMarkdownSerializer.serialize({
    items: ["跑步", "阅读"],
    logs: [
      { date: "2026-11-26", label: "看展" },
      { date: "2026-11-24", label: "跑步" },
      { date: "2026-11-26", label: "跑步" },
    ],
    extraSections: [],
  });
  const dates = raw.split("\n").filter((line) => /^\| 2026-/.test(line));
  assert.deepEqual(dates, [
    "| 2026-11-24 | 跑步 |",
    "| 2026-11-26 | 跑步 |",
    "| 2026-11-26 | 看展 |",
  ]);
});

import test from "node:test";
import assert from "node:assert/strict";

const bundle = await import(process.env.HABIT_BUNDLE);
const {
  addDays,
  activitiesOn,
  activeDaysInMonth,
  currentStreak,
  levelOf,
  longestStreak,
  monthMatrix,
  parseDateKey,
  weekDates,
} = bundle;

test("日期解析走本地时区，不因 UTC 偏移差一天", () => {
  const date = parseDateKey("2026-11-26");
  assert.equal(date.getFullYear(), 2026);
  assert.equal(date.getMonth(), 10);
  assert.equal(date.getDate(), 26);
  assert.equal(parseDateKey("2026-02-30"), null);
});

test("addDays 跨月跨年", () => {
  assert.equal(addDays("2026-11-30", 1), "2026-12-01");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
});

test("一周从周一开始", () => {
  assert.deepEqual(weekDates("2026-11-26"), [
    "2026-11-23",
    "2026-11-24",
    "2026-11-25",
    "2026-11-26",
    "2026-11-27",
    "2026-11-28",
    "2026-11-29",
  ]);
  // 周日属于它前面那周的末尾，而不是下一周的开头
  assert.equal(weekDates("2026-11-29")[0], "2026-11-23");
});

test("月矩阵补齐到整周", () => {
  const cells = monthMatrix(2026, 10);
  assert.equal(cells.length % 7, 0);
  assert.equal(cells[0].key, null);
  assert.equal(cells.filter((cell) => cell.key !== null).length, 30);
  // 2026-11-01 是周日 → 周一起始要空 6 格
  const firstDay = cells.findIndex((cell) => cell.key === "2026-11-01");
  assert.equal(firstDay, 6);
});

test("热力等级封顶 4 档", () => {
  assert.equal(levelOf(0), 0);
  assert.equal(levelOf(1), 1);
  assert.equal(levelOf(2), 2);
  assert.equal(levelOf(3), 3);
  assert.equal(levelOf(4), 4);
  assert.equal(levelOf(9), 4);
});

test("当天活动按条目顺序去重", () => {
  const data = {
    activities: ["健身", "游泳", "阅读"],
    logs: [
      { date: "2026-11-26", activity: "阅读" },
      { date: "2026-11-26", activity: "健身" },
      { date: "2026-11-26", activity: "健身" },
    ],
  };
  assert.deepEqual(activitiesOn(data, "2026-11-26"), ["健身", "阅读"]);
  assert.deepEqual(activitiesOn(data, "2026-11-25"), []);
});

test("连续天数：今天已打卡从今天往前数", () => {
  const data = {
    activities: ["健身"],
    logs: [
      { date: "2026-11-24", activity: "健身" },
      { date: "2026-11-25", activity: "健身" },
      { date: "2026-11-26", activity: "健身" },
    ],
  };
  assert.equal(currentStreak(data, "2026-11-26"), 3);
});

test("连续天数：今天还没打卡不归零，断在昨天才算断", () => {
  const data = {
    activities: ["健身"],
    logs: [
      { date: "2026-11-24", activity: "健身" },
      { date: "2026-11-25", activity: "健身" },
    ],
  };
  assert.equal(currentStreak(data, "2026-11-26"), 2);
  assert.equal(currentStreak(data, "2026-11-27"), 0);
});

test("最长连续跨月计算", () => {
  const data = {
    activities: ["健身"],
    logs: [
      { date: "2026-10-30", activity: "健身" },
      { date: "2026-10-31", activity: "健身" },
      { date: "2026-11-01", activity: "健身" },
      { date: "2026-11-03", activity: "健身" },
    ],
  };
  assert.equal(longestStreak(data), 3);
});

test("月活跃天数只算当天有活动的日子", () => {
  const data = {
    activities: ["健身", "游泳"],
    logs: [
      { date: "2026-11-26", activity: "健身" },
      { date: "2026-11-26", activity: "游泳" },
      { date: "2026-11-25", activity: "健身" },
      { date: "2026-10-31", activity: "健身" },
    ],
  };
  assert.equal(activeDaysInMonth(data, 2026, 10), 2);
});

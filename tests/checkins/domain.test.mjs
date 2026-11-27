import test from "node:test";
import assert from "node:assert/strict";

const bundle = await import(process.env.CHECKIN_BUNDLE);
const {
  addDays,
  currentStreak,
  levelOf,
  logsOn,
  monthShortLabels,
  parseDateKey,
  recentWeeks,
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

test("近三个月是 13 个完整周，最后一周包含今天", () => {
  const weeks = recentWeeks("2026-11-27", 13);
  assert.equal(weeks.length, 13);
  assert.equal(weeks.flat().length, 91);
  assert.equal(weeks[0][0], "2026-08-31");
  assert.equal(weeks[12][0], "2026-11-23");
  assert.equal(weeks[12][6], "2026-11-29");
  assert.ok(weeks.flat().includes("2026-11-27"));
  for (const week of weeks) assert.equal(week.length, 7);
  // 周日输入仍然落在同一周
  assert.deepEqual(recentWeeks("2026-11-29", 13), weeks);
});

test("近三个月跨年时仍然连续", () => {
  const weeks = recentWeeks("2026-01-15", 13);
  assert.equal(weeks[0][0], "2025-10-20");
  assert.equal(weeks[12][6], "2026-01-18");
  assert.equal(weeks.flat().filter((key) => key.startsWith("2025-")).length, 73);
});

test("月份短标签跟随语言", () => {
  const zh = monthShortLabels("zh");
  assert.equal(zh.length, 12);
  assert.equal(zh[0], "1月");
  assert.equal(zh[10], "11月");
  const en = monthShortLabels("en");
  assert.equal(en.length, 12);
  assert.equal(en[0], "Jan");
  assert.equal(en[10], "Nov");
});

test("热力等级封顶 4 档", () => {
  assert.equal(levelOf(0), 0);
  assert.equal(levelOf(1), 1);
  assert.equal(levelOf(2), 2);
  assert.equal(levelOf(3), 3);
  assert.equal(levelOf(4), 4);
  assert.equal(levelOf(9), 4);
});

test("当天记录按快捷项顺序去重，临时记录排在后面", () => {
  const data = {
    items: ["健身", "游泳", "阅读"],
    logs: [
      { date: "2026-11-26", label: "看展" },
      { date: "2026-11-26", label: "阅读" },
      { date: "2026-11-26", label: "健身" },
      { date: "2026-11-26", label: "健身" },
    ],
    extraSections: [],
  };
  assert.deepEqual(logsOn(data, "2026-11-26"), ["健身", "阅读", "看展"]);
  assert.deepEqual(logsOn(data, "2026-11-25"), []);
});

test("连续天数：今天已有记录从今天往前数", () => {
  const data = {
    items: ["健身"],
    logs: [
      { date: "2026-11-24", label: "健身" },
      { date: "2026-11-25", label: "健身" },
      { date: "2026-11-26", label: "健身" },
    ],
    extraSections: [],
  };
  assert.equal(currentStreak(data, "2026-11-26"), 3);
});

test("连续天数：今天还没记录不归零，断在昨天才算断", () => {
  const data = {
    items: ["健身"],
    logs: [
      { date: "2026-11-24", label: "健身" },
      { date: "2026-11-25", label: "健身" },
    ],
    extraSections: [],
  };
  assert.equal(currentStreak(data, "2026-11-26"), 2);
  assert.equal(currentStreak(data, "2026-11-27"), 0);
});

test("临时记录也计入连续天数", () => {
  const data = {
    items: [],
    logs: [
      { date: "2026-11-25", label: "看展" },
      { date: "2026-11-26", label: "修水管" },
      { date: "2026-10-31", label: "跑步" },
    ],
    extraSections: [],
  };
  assert.equal(currentStreak(data, "2026-11-26"), 2);
});

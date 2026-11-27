/**
 * 运动打卡的纯领域逻辑：类型、日格矩阵、热力分级、连续天数。
 *
 * 不碰 IO、不碰 Obsidian、不读系统时钟（今日由调用方传入），
 * 因此可以在 node 里直接跑测试。
 *
 * 数据口径：
 *   - 一个「事件」= 某天勾选了某个快捷条目（同一活动同一天只算一次）
 *   - 热力等级 = 当天去重后的活动数，封顶 4 档（0 无 / 1 / 2 / 3 / 4+）
 */

export interface HabitLog {
  /** YYYY-MM-DD（本地日期，不用 UTC） */
  date: string;
  activity: string;
}

export interface HabitData {
  /** 快捷条目，顺序即界面顺序（就是 Markdown 表格的行序） */
  activities: string[];
  logs: HabitLog[];
}

export type HabitLevel = 0 | 1 | 2 | 3 | 4;

/** 热力封顶档位：4 个及以上活动都算最深 */
export const HABIT_MAX_LEVEL = 4;

const WEEKDAY_LABELS_ZH = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
const WEEKDAY_LABELS_EN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** 周一起始的星期标签（索引与 mondayIndex 对齐） */
export function weekdayLabels(locale: "zh" | "en"): string[] {
  return locale === "zh" ? WEEKDAY_LABELS_ZH : WEEKDAY_LABELS_EN;
}

/** 月视图表头用的单字标签（中文只留「一二三…」） */
export function weekdayShortLabels(locale: "zh" | "en"): string[] {
  return weekdayLabels(locale).map((label) => (locale === "zh" ? label.replace("周", "") : label.slice(0, 1)));
}

export function emptyHabitData(): HabitData {
  return { activities: [], logs: [] };
}

// ============================================================
// 日期（一律按本地时间构造，避免 YYYY-MM-DD 被当成 UTC 解析后差一天）
// ============================================================

export function parseDateKey(key: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

export function formatDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

export function addDays(key: string, days: number): string {
  const date = parseDateKey(key);
  if (!date) return key;
  date.setDate(date.getDate() + days);
  return formatDateKey(date);
}

/** 周一为一周之首（与 GitHub 热力图 / 国内日历习惯一致） */
export function mondayIndex(key: string): number {
  const date = parseDateKey(key);
  if (!date) return 0;
  return (date.getDay() + 6) % 7;
}

/** 包含该日期的整周（周一 → 周日），7 个 YYYY-MM-DD */
export function weekDates(key: string): string[] {
  const start = addDays(key, -mondayIndex(key));
  return Array.from({ length: 7 }, (_, index) => addDays(start, index));
}

export interface MonthCell {
  key: string | null;
  day: number | null;
}

/**
 * 月历矩阵：补齐到整周（周一起始），前后空位用 null 占位。
 * 长度永远是 7 的倍数，渲染时直接铺 7 列即可，不会出现半行。
 */
export function monthMatrix(year: number, month: number): MonthCell[] {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: MonthCell[] = [];

  for (let index = 0; index < offset; index += 1) {
    cells.push({ key: null, day: null });
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push({
      key: `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      day,
    });
  }
  while (cells.length % 7 !== 0) cells.push({ key: null, day: null });

  return cells;
}

// ============================================================
// 事件查询与热力分级
// ============================================================

/** date → 当天去重后的活动名（保留快捷条目顺序） */
export function eventsByDate(data: HabitData): Map<string, string[]> {
  const order = new Map(data.activities.map((name, index) => [name, index]));
  const grouped = new Map<string, Set<string>>();

  for (const log of data.logs) {
    const set = grouped.get(log.date) ?? new Set<string>();
    set.add(log.activity);
    grouped.set(log.date, set);
  }

  const result = new Map<string, string[]>();
  for (const [date, set] of grouped) {
    result.set(
      date,
      [...set].sort(
        (a, b) => (order.get(a) ?? Number.MAX_SAFE_INTEGER) - (order.get(b) ?? Number.MAX_SAFE_INTEGER),
      ),
    );
  }
  return result;
}

export function activitiesOn(data: HabitData, date: string): string[] {
  return data.logs
    .filter((log) => log.date === date)
    .map((log) => log.activity)
    .filter((name, index, all) => all.indexOf(name) === index)
    .sort((a, b) => data.activities.indexOf(a) - data.activities.indexOf(b));
}

export function levelOf(count: number): HabitLevel {
  if (count <= 0) return 0;
  if (count >= HABIT_MAX_LEVEL) return HABIT_MAX_LEVEL;
  return count as HabitLevel;
}

export function levelOn(data: HabitData, date: string): HabitLevel {
  return levelOf(activitiesOn(data, date).length);
}

/** 当天有任一活动的日期集合（连续天数 / 月统计的唯一口径） */
export function activeDates(data: HabitData): Set<string> {
  return new Set(data.logs.map((log) => log.date));
}

/**
 * 当前连续天数。
 *
 * 今天还没打卡时从昨天往前算 —— 早上刚起床不该显示「连续归零」，
 * 只有昨天也缺卡才真正断。
 */
export function currentStreak(data: HabitData, today: string): number {
  const dates = activeDates(data);
  let cursor = dates.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (dates.has(cursor)) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

/** 某月有活动的天数（month 为 0 基，与 monthMatrix 一致） */
export function activeDaysInMonth(
  data: HabitData,
  year: number,
  month: number,
): number {
  const prefix = `${year}-${String(month + 1).padStart(2, "0")}-`;
  let count = 0;
  for (const date of activeDates(data)) {
    if (date.startsWith(prefix)) count += 1;
  }
  return count;
}

export function longestStreak(data: HabitData): number {
  const sorted = [...activeDates(data)].sort();
  let best = 0;
  let run = 0;
  let previous: string | null = null;

  for (const date of sorted) {
    run = previous && addDays(previous, 1) === date ? run + 1 : 1;
    best = Math.max(best, run);
    previous = date;
  }
  return best;
}


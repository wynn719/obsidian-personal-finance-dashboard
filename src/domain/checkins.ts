/**
 * 热力记录的纯领域逻辑：快捷项、日记录、热力分级、连续天数。
 *
 * 不碰 IO、不碰 Obsidian、不读系统时钟（今日由调用方传入），
 * 因此可以在 node 里直接跑测试。
 *
 * 数据口径：
 *   - 一条「记录」= 某天做了一件事（同名同天只算一次）
 *   - 快捷项只是常用入口，记录可以指向快捷项之外的任意名称
 *   - 热力等级 = 当天去重后的记录数，封顶 4 档（0 无 / 1 / 2 / 3 / 4+）
 */

export interface CheckinLog {
  /** YYYY-MM-DD（本地日期，不用 UTC） */
  date: string;
  /** 做了的事；不要求是快捷项 */
  label: string;
}

export interface CheckinExtraSection {
  /** `# 标题` 里的标题，原样保留 */
  title: string;
  /** 标题下到下一个一级标题之间的原始行 */
  lines: string[];
}

export interface CheckinData {
  /** 快捷项，顺序即界面顺序（就是 Markdown 表格的行序） */
  items: string[];
  logs: CheckinLog[];
  /** 手写的其它一级区块；写回时原样保留，历史记录不因删快捷项而消失 */
  extraSections: CheckinExtraSection[];
}

export type CheckinLevel = 0 | 1 | 2 | 3 | 4;

/** 热力封顶档位：4 条及以上记录都算最深 */
export const CHECKIN_MAX_LEVEL = 4;

const WEEKDAY_LABELS_ZH = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
const WEEKDAY_LABELS_EN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTH_LABELS_ZH = [
  "1月", "2月", "3月", "4月", "5月", "6月",
  "7月", "8月", "9月", "10月", "11月", "12月",
];
const MONTH_LABELS_EN = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/** 周一起始的星期标签（索引与 mondayIndex 对齐） */
export function weekdayLabels(locale: "zh" | "en"): string[] {
  return locale === "zh" ? WEEKDAY_LABELS_ZH : WEEKDAY_LABELS_EN;
}

/** 热力图月份表头用的短标签（1月 / Jan） */
export function monthShortLabels(locale: "zh" | "en"): string[] {
  return locale === "zh" ? MONTH_LABELS_ZH : MONTH_LABELS_EN;
}

export function emptyCheckinData(): CheckinData {
  return { items: [], logs: [], extraSections: [] };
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

/**
 * 截至 endKey 所在周的最近 count 个完整周（周一 → 周日）。
 *
 * 最后一周包含 endKey，方便热力图始终以「当前周」收尾；
 * 返回 count 个数组，每个数组 7 个 YYYY-MM-DD。
 */
export function recentWeeks(endKey: string, count: number): string[][] {
  if (count <= 0) return [];

  const currentWeek = weekDates(endKey);
  const start = addDays(currentWeek[0], -7 * (count - 1));

  return Array.from({ length: count }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => addDays(start, week * 7 + day)),
  );
}

// ============================================================
// 记录查询与热力分级
// ============================================================

/**
 * 某天的记录名（去重）。快捷项按用户顺序在前，
 * 临时记录按写入顺序跟在后面；这样日条和热力格的口径完全一致。
 */
export function logsOn(data: CheckinData, date: string): string[] {
  const order = new Map(data.items.map((item, index) => [item, index]));
  const seen = new Set<string>();
  const labels: string[] = [];

  for (const log of data.logs) {
    if (log.date !== date || seen.has(log.label)) continue;
    seen.add(log.label);
    labels.push(log.label);
  }

  return labels.sort(
    (a, b) =>
      (order.get(a) ?? Number.MAX_SAFE_INTEGER) -
      (order.get(b) ?? Number.MAX_SAFE_INTEGER),
  );
}

export function levelOf(count: number): CheckinLevel {
  if (count <= 0) return 0;
  if (count >= CHECKIN_MAX_LEVEL) return CHECKIN_MAX_LEVEL;
  return count as CheckinLevel;
}

export function levelOn(data: CheckinData, date: string): CheckinLevel {
  return levelOf(logsOn(data, date).length);
}

/** 有任一记录的日期集合（连续天数的唯一口径） */
export function recordedDates(data: CheckinData): Set<string> {
  return new Set(data.logs.map((log) => log.date));
}

/**
 * 当前连续天数。
 *
 * 今天还没记录时从昨天往前算 —— 早上刚起床不该显示「连续归零」，
 * 只有昨天也缺记录才真正断。
 */
export function currentStreak(data: CheckinData, today: string): number {
  const dates = recordedDates(data);
  let cursor = dates.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (dates.has(cursor)) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

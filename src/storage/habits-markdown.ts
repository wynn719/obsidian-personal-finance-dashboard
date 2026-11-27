/**
 * Markdown ⇄ HabitData（`Finance/Habits.md`）。
 *
 * 纯字符串处理：不碰 Obsidian API、不读磁盘，IO 由 HabitStore 负责。
 *
 * 文件结构：
 *
 *   # Activities
 *   | Name |
 *   |------|
 *   | 健身 |
 *   | 游泳 |
 *
 *   # Logs
 *   | Date | Activity |
 *   |------|----------|
 *   | 2026-11-26 | 健身 |
 *
 * 手改优先：Activities 也接受 `- 健身` 这种列表写法；Logs 每天每活动只保留
 * 一行（幂等），孤儿行（活动已删）读入后保留，写回时原样落盘。
 */

import { isValidDateString } from "../domain/recurring";
import { emptyHabitData, type HabitData, type HabitLog } from "../domain/habits";

/** 按 `# 标题` 切节（`##` 不算），与 Misc 解析同一套语义 */
function splitSections(markdown: string): Array<{ title: string; lines: string[] }> {
  const sections: Array<{ title: string; lines: string[] }> = [];
  let current: { title: string; lines: string[] } | null = null;

  for (const raw of markdown.split("\n")) {
    const line = raw.trim();
    if (/^#\s+/.test(line) && !/^##\s+/.test(line)) {
      current = { title: line.replace(/^#\s+/, ""), lines: [] };
      sections.push(current);
    } else if (current) {
      current.lines.push(raw);
    }
  }
  return sections;
}

/** 表格行保留空列（首位/末位竖线剥掉再 split），与 Misc 解析保持一致 */
function parseTableRow(line: string): string[] {
  let text = line.trim();
  if (text.startsWith("|")) text = text.slice(1);
  if (text.endsWith("|")) text = text.slice(0, -1);
  return text.split("|").map((cell) => cell.trim());
}

function isSeparator(cells: string[]): boolean {
  return cells.length > 0 && cells.every((cell) => cell === "" || /^:?-+:?$/.test(cell));
}

/** 数据行（跳过表头与分隔行） */
function extractTableRows(lines: string[]): string[][] {
  const rows: string[][] = [];
  let headerSkipped = false;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line.startsWith("|")) continue;
    if (!headerSkipped) {
      headerSkipped = true;
      continue;
    }
    const cells = parseTableRow(line);
    if (isSeparator(cells)) continue;
    rows.push(cells);
  }
  return rows;
}

function parseActivities(lines: string[]): string[] {
  const names: string[] = [];

  for (const cells of extractTableRows(lines)) {
    const name = cells[0]?.trim() ?? "";
    if (name && !names.includes(name)) names.push(name);
  }

  // 列表写法兜底（`- 健身` / `* 健身`）
  if (names.length === 0) {
    for (const raw of lines) {
      const match = /^\s*[-*+]\s+(.*\S)\s*$/.exec(raw);
      if (!match) continue;
      const name = match[1].trim();
      if (name && !names.includes(name)) names.push(name);
    }
  }

  return names;
}

function parseLogs(lines: string[]): HabitLog[] {
  const logs: HabitLog[] = [];
  const seen = new Set<string>();

  for (const cells of extractTableRows(lines)) {
    if (cells.length < 2) continue;
    const date = cells[0].trim();
    const activity = cells[1].trim();
    if (!isValidDateString(date) || !activity) continue;

    const dedupeKey = `${date}|${activity}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    logs.push({ date, activity });
  }

  return logs;
}

export class HabitMarkdownParser {
  static parse(markdown: string): HabitData {
    const data = emptyHabitData();

    for (const section of splitSections(markdown)) {
      const title = section.title;
      if (title.includes("Activities") || title.includes("条目")) {
        data.activities = parseActivities(section.lines);
      } else if (title.includes("Logs") || title.includes("打卡")) {
        data.logs = parseLogs(section.lines);
      }
    }

    return data;
  }
}

export class HabitMarkdownSerializer {
  static serialize(data: HabitData): string {
    const parts: string[] = [];

    parts.push("# Activities\n");
    if (data.activities.length > 0) {
      parts.push("| Name |");
      parts.push("|------|");
      for (const name of data.activities) parts.push(`| ${name} |`);
      parts.push("");
    }

    if (data.logs.length > 0) {
      parts.push("# Logs\n");
      parts.push("| Date | Activity |");
      parts.push("|------|----------|");
      // 日期升序、同日按条目顺序：手翻文件时是顺着时间读的
      const order = new Map(data.activities.map((name, index) => [name, index]));
      const sorted = [...data.logs].sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          (order.get(a.activity) ?? Number.MAX_SAFE_INTEGER) -
            (order.get(b.activity) ?? Number.MAX_SAFE_INTEGER) ||
          a.activity.localeCompare(b.activity),
      );
      for (const log of sorted) parts.push(`| ${log.date} | ${log.activity} |`);
      parts.push("");
    }

    return parts.join("\n");
  }
}

/**
 * Markdown ⇄ CheckinData（`Finance/Checkins.md`）。
 *
 * 纯字符串处理：不碰 Obsidian API、不读磁盘，IO 由 CheckinStore 负责。
 *
 * 文件结构：
 *
 *   # Items
 *   | Name |
 *   |------|
 *   | 跑步 |
 *   | 阅读 |
 *
 *   # Logs
 *   | Date | Item |
 *   |------|------|
 *   | 2026-11-27 | 跑步 |
 *   | 2026-11-27 | 看展 |
 *
 * 「记录」是事实，可以指向快捷项之外的任意名称；「快捷项」只是常用入口。
 * 手改优先：Items 也接受 `- 跑步` 列表写法；旧版 `Habits.md` 的
 * `# Activities` / `# Logs` 继续可读。未知的一级区块原样保留，写回时不丢。
 */

import { isValidDateString } from "../domain/recurring";
import {
  emptyCheckinData,
  type CheckinData,
  type CheckinExtraSection,
  type CheckinLog,
} from "../domain/checkins";

type SectionKind = "items" | "logs" | "extra";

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

/** 新名字精确匹配；旧版手写标题（Activities / 条目 / 打卡）宽匹配 */
function sectionKind(title: string): SectionKind {
  const normalized = title.trim().toLowerCase();
  // 新名字用精确匹配，避免把 `# Items to buy` 这类手写区块吃进数据；
  // Activities / 条目 / 打卡 兼容旧版手写的标题。
  if (
    ["items", "条目", "快捷项"].includes(normalized) ||
    normalized.includes("activities") ||
    normalized.includes("条目")
  ) {
    return "items";
  }
  if (
    ["logs", "records", "记录", "打卡", "打卡记录"].includes(normalized) ||
    normalized.includes("打卡")
  ) {
    return "logs";
  }
  return "extra";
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

function parseItems(lines: string[]): string[] {
  const names: string[] = [];

  for (const cells of extractTableRows(lines)) {
    const name = cells[0]?.trim() ?? "";
    if (name && !names.includes(name)) names.push(name);
  }

  // 列表写法兜底（`- 跑步` / `* 跑步`）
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

function parseLogs(lines: string[]): CheckinLog[] {
  const logs: CheckinLog[] = [];
  const seen = new Set<string>();

  for (const cells of extractTableRows(lines)) {
    if (cells.length < 2) continue;
    const date = cells[0].trim();
    const label = cells[1].trim();
    if (!isValidDateString(date) || !label) continue;

    const dedupeKey = `${date}|${label}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    logs.push({ date, label });
  }

  return logs;
}

/** 去掉区块首尾的空行，写回时由序列化器统一补空行 */
function trimBlankEdges(lines: string[]): string[] {
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start].trim() === "") start += 1;
  while (end > start && lines[end - 1].trim() === "") end -= 1;
  return lines.slice(start, end);
}

export class CheckinMarkdownParser {
  static parse(markdown: string): CheckinData {
    const data = emptyCheckinData();

    for (const section of splitSections(markdown)) {
      const kind = sectionKind(section.title);
      if (kind === "items") {
        data.items = parseItems(section.lines);
      } else if (kind === "logs") {
        data.logs = parseLogs(section.lines);
      } else {
        const sectionData: CheckinExtraSection = {
          title: section.title,
          lines: trimBlankEdges(section.lines),
        };
        data.extraSections.push(sectionData);
      }
    }

    return data;
  }
}

export class CheckinMarkdownSerializer {
  static serialize(data: CheckinData): string {
    const lines: string[] = [];

    lines.push("# Items");
    if (data.items.length > 0) {
      lines.push("");
      lines.push("| Name |");
      lines.push("|------|");
      for (const name of data.items) lines.push(`| ${name} |`);
    }

    if (data.logs.length > 0) {
      lines.push("");
      lines.push("# Logs");
      lines.push("");
      lines.push("| Date | Item |");
      lines.push("|------|------|");
      // 日期升序、同日按快捷项顺序：手翻文件时是顺着时间读的
      const order = new Map(data.items.map((name, index) => [name, index]));
      const sorted = [...data.logs].sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          (order.get(a.label) ?? Number.MAX_SAFE_INTEGER) -
            (order.get(b.label) ?? Number.MAX_SAFE_INTEGER) ||
          a.label.localeCompare(b.label),
      );
      for (const log of sorted) lines.push(`| ${log.date} | ${log.label} |`);
    }

    for (const section of data.extraSections ?? []) {
      lines.push("");
      lines.push(`# ${section.title}`);
      for (const line of trimBlankEdges(section.lines)) lines.push(line);
    }

    return `${lines.join("\n").trimEnd()}\n`;
  }
}

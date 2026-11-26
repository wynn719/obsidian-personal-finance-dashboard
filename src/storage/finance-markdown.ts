/**
 * Markdown ⇄ FinanceData for the per-year files (`Finance/2025.md`).
 *
 * Pure string processing — no Obsidian API, no file access. The repository
 * owns IO; this module only knows the document format, which keeps the
 * round-trip behaviour directly unit-testable.
 */

import type {
  CashFlowRecord,
  CategoryAmount,
  DividendRecord,
  FinanceData,
} from "../domain/models";
import { generateId } from "../shared/ids";

function parseMarkdownTableRow(line: string): string[] {
  return line
    .split("|")
    .map((cell) => cell.trim())
    .filter((cell) => cell.length > 0);
}

export class MarkdownParser {
  static parse(markdown: string): FinanceData {
    const data: FinanceData = {
      assetSnapshots: [],
      cashFlowRecords: [],
      dividendRecords: [],
    };

    const lines = markdown.split("\n");
    let currentSection: "none" | "assets" | "cashflow" | "dividends" = "none";
    let currentMonth: string | null = null;
    let currentNote: string | null = null;
    let currentCategories: CategoryAmount[] = [];
    let inTable = false;
    let headerParsed = false;

    const flushSnapshot = () => {
      if (currentMonth && currentCategories.length > 0) {
        const totalAssets = currentCategories.reduce(
          (sum, c) => sum + c.amount,
          0,
        );
        data.assetSnapshots.push({
          id: `snap-${currentMonth}`,
          month: currentMonth,
          categories: [...currentCategories],
          totalAssets,
          note: currentNote ?? undefined,
        });
      }
      currentMonth = null;
      currentNote = null;
      currentCategories = [];
      inTable = false;
      headerParsed = false;
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();

      // Detect top-level sections (# heading)
      if (/^#\s+/.test(line) && !/^##\s+/.test(line)) {
        // Flush any pending asset snapshot
        if (currentSection === "assets") {
          flushSnapshot();
        }

        if (line.includes("Asset Snapshots") || line.includes("资产快照")) {
          currentSection = "assets";
        } else if (
          line.includes("Cash Flow Records") ||
          line.includes("收支记录")
        ) {
          currentSection = "cashflow";
          inTable = false;
          headerParsed = false;
        } else if (
          line.includes("Dividend Records") ||
          line.includes("股息记录")
        ) {
          currentSection = "dividends";
          inTable = false;
          headerParsed = false;
        } else {
          currentSection = "none";
        }
        continue;
      }

      if (currentSection === "assets") {
        // Detect month heading (## YYYY-MM)
        const monthMatch = line.match(/^##\s+(\d{4}-\d{2})/);
        if (monthMatch) {
          flushSnapshot();
          currentMonth = monthMatch[1];
          continue;
        }

        // Detect note (> blockquote)
        if (line.startsWith(">")) {
          currentNote = line.substring(1).trim();
          continue;
        }

        // Parse table rows
        if (line.startsWith("|")) {
          if (!inTable) {
            inTable = true;
            headerParsed = false;
            continue; // Skip header row
          }
          if (!headerParsed) {
            headerParsed = true;
            continue; // Skip separator row (|---|---|---|)
          }

          const cells = parseMarkdownTableRow(line);
          if (cells.length >= 2) {
            const category = cells[0];
            const amount = parseFloat(cells[1]) || 0;
            const details = cells[2] || undefined;
            currentCategories.push({ category, amount, details });
          }
          continue;
        }

        // Empty line or non-table line resets table state
        if (line === "") {
          inTable = false;
          headerParsed = false;
        }
      }

      if (currentSection === "cashflow") {
        if (line.startsWith("|")) {
          if (!inTable) {
            inTable = true;
            headerParsed = false;
            continue; // Skip header row
          }
          if (!headerParsed) {
            headerParsed = true;
            continue; // Skip separator row
          }

          const cells = parseMarkdownTableRow(line);
          if (cells.length >= 4) {
            const record: CashFlowRecord = {
              id: generateId(),
              date: cells[0],
              type: cells[1] as "income" | "expense",
              category: cells[2],
              amount: parseFloat(cells[3]) || 0,
              note: cells[4] || undefined,
            };
            data.cashFlowRecords.push(record);
          }
          continue;
        }

        if (line === "") {
          inTable = false;
          headerParsed = false;
        }
      }

      if (currentSection === "dividends") {
        if (line.startsWith("|")) {
          if (!inTable) {
            inTable = true;
            headerParsed = false;
            continue; // Skip header row
          }
          if (!headerParsed) {
            headerParsed = true;
            continue; // Skip separator row
          }

          const cells = parseMarkdownTableRow(line);
          if (cells.length >= 3) {
            const record: DividendRecord = {
              id: generateId(),
              date: cells[0],
              stockName: cells[1],
              amount: parseFloat(cells[2]) || 0,
              note: cells[3] || undefined,
            };
            data.dividendRecords.push(record);
          }
          continue;
        }

        if (line === "") {
          inTable = false;
          headerParsed = false;
        }
      }
    }

    // Flush last pending asset snapshot
    if (currentSection === "assets") {
      flushSnapshot();
    }

    return data;
  }

  /** Parse a markdown table row into cell values */
  private static parseTableRow(line: string): string[] {
    return parseMarkdownTableRow(line);
  }
}

// ============================================================
// Markdown Serializer – writes FinanceData to Markdown
// ============================================================

export class MarkdownSerializer {
  static serialize(data: FinanceData): string {
    const parts: string[] = [];

    // Header
    parts.push("# Asset Snapshots\n");

    // Sort snapshots by month descending (newest first)
    const sortedSnapshots = [...data.assetSnapshots].sort((a, b) =>
      b.month.localeCompare(a.month),
    );

    for (const snapshot of sortedSnapshots) {
      parts.push(`## ${snapshot.month}`);
      if (snapshot.note) {
        parts.push(`> ${snapshot.note}`);
      }
      parts.push("");
      parts.push("| Category | Amount | Details |");
      parts.push("|----------|--------|---------|");

      for (const cat of snapshot.categories) {
        const details = cat.details ?? "";
        parts.push(`| ${cat.category} | ${cat.amount} | ${details} |`);
      }
      parts.push("");
    }

    // Cash Flow Records
    parts.push("# Cash Flow Records\n");

    if (data.cashFlowRecords.length > 0) {
      parts.push("| Date | Type | Category | Amount | Note |");
      parts.push("|------|------|----------|--------|------|");

      // Sort by date descending
      const sortedCashFlow = [...data.cashFlowRecords].sort((a, b) =>
        b.date.localeCompare(a.date),
      );

      for (const record of sortedCashFlow) {
        const note = record.note ?? "";
        parts.push(
          `| ${record.date} | ${record.type} | ${record.category} | ${record.amount} | ${note} |`,
        );
      }
      parts.push("");
    }

    // Dividend Records
    parts.push("# Dividend Records\n");

    if (data.dividendRecords.length > 0) {
      parts.push("| Date | Stock | Amount | Note |");
      parts.push("|------|-------|--------|------|");

      // Sort by date ascending
      const sortedDividends = [...data.dividendRecords].sort((a, b) =>
        a.date.localeCompare(b.date),
      );

      for (const record of sortedDividends) {
        const note = record.note ?? "";
        parts.push(
          `| ${record.date} | ${record.stockName} | ${record.amount} | ${note} |`,
        );
      }
      parts.push("");
    }

    return parts.join("\n");
  }
}

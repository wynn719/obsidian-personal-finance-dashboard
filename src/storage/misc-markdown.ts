/**
 * Markdown ⇄ MiscData for the standalone non-yearly file (`Finance/Misc.md`).
 *
 * Pure string processing — no Obsidian API, no file access. The repository
 * owns IO.
 */

import type {
  DividendYieldRow,
  EtfPremiumRow,
  HoldingCurrency,
  IndexSignal,
  IndexSignalZone,
  MarketTurnoverDay,
  MarketTurnoverSnapshot,
  MiscData,
  RecurringExpense,
  RecurringFrequency,
  StockHolding,
} from "../domain/models";
import { convertCurrency } from "../domain/valuation";
import { isValidDateString } from "../domain/recurring";
import { generateId } from "../shared/ids";
import { roundAmount } from "../shared/money";

// ============================================================
// Misc Markdown Parser / Serializer – standalone non-yearly data file
//
// File structure:
//   Finance/Misc.md
//
//   # Stock Holdings
//   | Name | Amount | Symbol | Shares | Price | Change% | Currency | FXRate | CostPrice | UpdatedAt |
//   |------|--------|--------|--------|-------|---------|----------|--------|-----------|-----------|
//   | 五粮液 | 257800 | 000858 | 3600 | 71.83 | 0.79 | CNY | 1 | -8.5 | 2026-09-01T16:00:00+08:00 |
//   (CostPrice is the per-share diluted cost; it may be negative or zero.)
//
//   # Recurring Expenses
//   | Name | Amount | Category | Frequency | StartDate | EndDate | Note |
//   |------|--------|----------|-----------|-----------|---------|------|
//   | iCloud 存储 | 6 | 订阅 | monthly | 2025-01-15 |  |  |
//   (Frequency is weekly / monthly; EndDate blank = ongoing.)
//
//   # Index Signal
//   | IndexCode | Name | TradeDate | Close | MA250 | Deviation% | Zone | UpdatedAt |
//
//   # Dividend Yields
//   | Name | Symbol | DivType | AnnualPeriod | InterimPeriod | TTM | Price | Yield% | Pending | UpdatedAt |
//
//   # ETF Premiums
//   | Code | Name | Price | Premium% | Fee% | Scale | UpdatedAt |
//
//   # Market Turnover
//   | TradeDate | AShare(100M) | PrevAShare(100M) | Change% | Basis | HsTech(100M HKD) | UpdatedAt | Live |
//
//   # Market Turnover Week
//   | Date | AShare(100M) |
//
// ============================================================

/** Split the misc markdown into `# section` blocks (title + raw lines) */
function splitMiscSections(
  markdown: string,
): Array<{ title: string; lines: string[] }> {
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

/**
 * Parse a markdown table row keeping empty cells — required for positional
 * parsing of sections with optional columns (unlike parseMarkdownTableRow,
 * which drops empty cells and shifts indices).
 */
function parseTableRowKeepEmpty(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  return s.split("|").map((cell) => cell.trim());
}

/** Extract data rows (header + separator skipped) from a markdown table block */
function extractTableRows(lines: string[]): string[][] {
  const rows: string[][] = [];
  let headerSkipped = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line.startsWith("|")) continue;
    if (!headerSkipped) {
      headerSkipped = true;
      continue; // header row
    }
    const cells = parseTableRowKeepEmpty(line);
    if (cells.length > 0 && cells.every((c) => c === "" || /^:?-+:?$/.test(c))) {
      continue; // separator row (|---|)
    }
    rows.push(cells);
  }
  return rows;
}

/** Parse rows of the `# Stock Holdings` section (legacy column variants supported) */
function parseHoldingRows(lines: string[]): StockHolding[] {
  const holdings: StockHolding[] = [];
  let inTable = false;
  let headerParsed = false;

  for (const raw of lines) {
    const line = raw.trim();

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
      // Keep empty cells: an empty CostPrice followed by UpdatedAt must not
      // shift the timestamp into the cost column.
      const cells = parseTableRowKeepEmpty(line);
      if (cells.length >= 2) {
        // Current 10-column: Name | Amount | Symbol | Shares | Price | Change% | Currency | FXRate | CostPrice | UpdatedAt
        // Legacy 9-column: same without CostPrice (cost stays undefined)
        // Legacy 8-column (with Note): Note dropped
        // Legacy 7-column (without Currency/FXRate): currency inferred from symbol
        // Legacy 3-column (Name | Amount | Note): only name/amount survive
        const hasQuoteCols = cells.length >= 6;
        const hasCurrencyCols = cells.length >= 8;
        const hasCostCol = cells.length >= 10;
        const name = cells[0];
        // Normalize legacy float artifacts (60671.36000000001 → 60671.36),
        // so old files self-heal on the next save
        const amount = roundAmount(parseFloat(cells[1]) || 0);
        let symbol = hasQuoteCols ? cells[2].trim() : "";
        let shares = hasQuoteCols ? parseFloat(cells[3]) || 0 : 0;
        let price = hasQuoteCols ? parseFloat(cells[4]) || 0 : 0;
        let changePct = hasQuoteCols
          ? parseFloat(cells[5].replace("%", "")) || 0
          : 0;
        let currency: HoldingCurrency | undefined = hasCurrencyCols
          ? (cells[6].trim().toUpperCase() as HoldingCurrency)
          : undefined;
        let fxRate = hasCurrencyCols ? parseFloat(cells[7]) || 0 : 0;
        let quoteTime: string | undefined;
        let costPrice: number | undefined;

        if (hasCostCol) {
          const cost = parseFloat(cells[8]);
          // 摊薄成本允许为负或 0；空 cell / 非法文本才视为未填写
          costPrice = Number.isFinite(cost) ? roundAmount(cost, 4) : undefined;
          quoteTime = cells[9] || undefined;
        } else if (cells.length >= 9) {
          quoteTime = cells[8] || undefined;
        } else if (cells.length >= 8) {
          // Legacy 8-column: cells[6]=Note, cells[7]=UpdatedAt — wait for
          // actual 9-col detection above; for 8 cols assume Note variant
          quoteTime = undefined;
        }

        // Infer currency from symbol when missing/invalid
        if (
          !currency ||
          !["CNY", "HKD", "USD"].includes(currency) ||
          fxRate <= 0
        ) {
          if (/^\d{5}$/.test(symbol)) {
            currency = "HKD";
            fxRate = fxRate > 0 ? fxRate : 0.86;
          } else if (symbol && /^[A-Z]/i.test(symbol)) {
            currency = "USD";
            fxRate = fxRate > 0 ? fxRate : 6.72;
          } else {
            currency = "CNY";
            fxRate = 1;
          }
        }

        holdings.push({
          id: generateId(),
          name,
          amount,
          symbol,
          shares,
          currency,
          fxRate,
          price: price > 0 ? price : undefined,
          costPrice,
          priceChangePercent: hasQuoteCols ? changePct : undefined,
          quoteTime: quoteTime || undefined,
        });
      }
      continue;
    }

    if (line === "") {
      inTable = false;
      headerParsed = false;
    }
  }

  return holdings;
}

/** Parse the `# Recurring Expenses` section */
function parseRecurringExpenseRows(lines: string[]): RecurringExpense[] {
  const rules: RecurringExpense[] = [];

  // Name | Amount | Category | Frequency | StartDate | EndDate | Note
  for (const cells of extractTableRows(lines)) {
    if (cells.length < 5) continue;

    const name = cells[0].trim();
    const amount = roundAmount(parseFloat(cells[1]) || 0);
    const category = cells[2].trim();
    const frequency = parseRecurringFrequency(cells[3]);
    const startDate = cells[4].trim();
    const endDate = cells[5]?.trim() || undefined;
    const note = cells[6]?.trim() || undefined;

    if (!name || !category || !frequency) continue;
    if (!Number.isFinite(amount) || amount <= 0) continue;
    if (!isValidDateString(startDate)) continue;
    // An end date earlier than the first charge is a broken row, not "ongoing"
    if (endDate && !isValidDateString(endDate)) continue;
    if (endDate && endDate < startDate) continue;

    rules.push({
      id: generateId(),
      name,
      amount,
      category,
      frequency,
      startDate,
      endDate,
      note,
    });
  }

  return rules;
}

/** Accept English and Chinese frequency labels; unknown values are rejected */
function parseRecurringFrequency(
  raw: string,
): RecurringFrequency | null {
  const value = raw.trim().toLowerCase();
  if (value === "weekly" || value === "每周") return "weekly";
  if (value === "monthly" || value === "每月") return "monthly";
  return null;
}

/** Parse the `# Index Signal` section (a single data row) */
function parseIndexSignalRows(lines: string[]): IndexSignal | null {
  const rows = extractTableRows(lines);
  if (rows.length === 0) return null;
  // IndexCode | Name | TradeDate | Close | MA250 | Deviation% | Zone | UpdatedAt | Live | Change%
  // Live / Change% 是盘中实时价的附加列；老文件只有前 8 列，读不到就按非实时处理。
  const cells = rows[0];
  if (cells.length < 8) return null;
  const indexCode = cells[0].trim();
  const tradeDate = cells[2].trim();
  const close = parseFloat(cells[3]);
  const ma250 = parseFloat(cells[4]);
  const zone = cells[6].trim() as IndexSignalZone;
  if (!indexCode || !tradeDate) return null;
  if (!Number.isFinite(close) || !Number.isFinite(ma250)) return null;
  if (!["buy", "hold", "sell", "overheat"].includes(zone)) return null;
  const deviation = roundAmount(parseFloat(cells[5]));
  const live = cells.length >= 10 && cells[8].trim() === "1";
  const changePercent = cells.length >= 10 ? parseFloat(cells[9]) : NaN;
  return {
    indexCode,
    indexName: cells[1].trim(),
    tradeDate,
    close,
    ma250,
    deviation: Number.isFinite(deviation) ? deviation : 0,
    zone,
    updatedAt: cells[7].trim(),
    ...(live ? { live: true } : {}),
    ...(Number.isFinite(changePercent)
      ? { changePercent: roundAmount(changePercent) }
      : {}),
  };
}

/** Parse the `# Dividend Yields` section */
function parseDividendYieldRows(lines: string[]): DividendYieldRow[] {
  const rows: DividendYieldRow[] = [];
  // Name | Symbol | DivType | AnnualPeriod | InterimPeriod | TTM | Price | Yield% | Pending | UpdatedAt
  for (const cells of extractTableRows(lines)) {
    if (cells.length < 8) continue;
    const name = cells[0].trim();
    const symbol = cells[1].trim();
    const divType = cells[2].trim() === "semi" ? "semi" : "annual";
    const annualPeriod = cells[3].trim();
    const interimPeriod = cells[4].trim() || undefined;
    const ttmPerShare = roundAmount(parseFloat(cells[5]) || 0, 4);
    const price = roundAmount(parseFloat(cells[6]) || 0);
    const yieldPct = roundAmount(parseFloat(cells[7]) || 0);
    if (!name || !symbol) continue;
    rows.push({
      name,
      symbol,
      divType,
      annualPeriod,
      interimPeriod,
      ttmPerShare,
      price,
      yieldPct,
      pendingAnnual: cells[8]?.trim() || undefined,
      updatedAt: cells[9]?.trim() || "",
    });
  }
  return rows;
}

/** Parse the `# ETF Premiums` section */
function parseEtfPremiumRows(lines: string[]): EtfPremiumRow[] {
  const rows: EtfPremiumRow[] = [];
  // Code | Name | Price | Premium% | Fee% | Scale | UpdatedAt
  for (const cells of extractTableRows(lines)) {
    if (cells.length < 6) continue;
    const code = cells[0].trim();
    const price = roundAmount(parseFloat(cells[2]) || 0, 3);
    const premium = roundAmount(parseFloat(cells[3]));
    if (!code) continue;
    rows.push({
      code,
      name: cells[1].trim(),
      price,
      premium,
      fee: roundAmount(parseFloat(cells[4]) || 0),
      scale: roundAmount(parseFloat(cells[5]) || 0),
      updatedAt: cells[6]?.trim() || "",
    });
  }
  return rows;
}

/** Parse the single-row `# Market Turnover` section */
function parseMarketTurnoverRow(
  lines: string[],
): MarketTurnoverSnapshot | null {
  const rows = extractTableRows(lines);
  if (rows.length === 0) return null;

  // TradeDate | AShare(100M) | PrevAShare(100M) | Change% | Basis | HsTech(100M HKD) | UpdatedAt | Live
  const cells = rows[0];
  if (cells.length < 8) return null;

  const tradeDate = cells[0].trim();
  const aShareYi = roundAmount(parseFloat(cells[1]));
  if (!isValidDateString(tradeDate) || !(aShareYi > 0)) return null;

  const prevAShareYi = parseFloat(cells[2]);
  const change = parseFloat(cells[3].replace("%", ""));
  const basis =
    cells[4].trim() === "same-time" ? "same-time" : ("full-day" as const);
  const hsTechYi = parseFloat(cells[5]);
  const live = cells[7].trim() === "1" || cells[7].trim() === "true";

  return {
    tradeDate,
    aShareYi,
    ...(Number.isFinite(prevAShareYi) && prevAShareYi > 0
      ? { prevAShareYi: roundAmount(prevAShareYi) }
      : {}),
    ...(Number.isFinite(change)
      ? { aShareChangePct: roundAmount(change) }
      : {}),
    compareBasis: basis,
    ...(Number.isFinite(hsTechYi) && hsTechYi > 0
      ? { hsTechYi: roundAmount(hsTechYi) }
      : {}),
    // Attached by MiscMarkdownParser once both sections are read.
    week: [],
    updatedAt: cells[6]?.trim() || "",
    live,
  };
}

/** Parse the `# Market Turnover Week` section (one row per trading day) */
function parseMarketTurnoverWeekRows(lines: string[]): MarketTurnoverDay[] {
  const days: MarketTurnoverDay[] = [];
  const seen = new Set<string>();

  // Date | AShare(100M)
  for (const cells of extractTableRows(lines)) {
    if (cells.length < 2) continue;
    const date = cells[0].trim();
    const aShareYi = roundAmount(parseFloat(cells[1]));
    if (!isValidDateString(date) || !(aShareYi > 0) || seen.has(date)) {
      continue;
    }
    seen.add(date);
    days.push({ date, aShareYi });
  }

  return days.sort((a, b) => a.date.localeCompare(b.date));
}

export class MiscMarkdownParser {
  static parse(markdown: string): MiscData {
    const data: MiscData = { stockHoldings: [] };
    let marketTurnover: MarketTurnoverSnapshot | null = null;
    let turnoverWeek: MarketTurnoverDay[] = [];

    for (const section of splitMiscSections(markdown)) {
      const title = section.title;
      if (title.includes("Stock Holdings") || title.includes("股票持仓")) {
        data.stockHoldings = parseHoldingRows(section.lines);
      } else if (
        title.includes("Recurring Expenses") ||
        title.includes("经常性支出")
      ) {
        data.recurringExpenses = parseRecurringExpenseRows(section.lines);
      } else if (
        title.includes("Index Signal") ||
        title.includes("指数信号")
      ) {
        data.indexSignal = parseIndexSignalRows(section.lines) ?? undefined;
      } else if (
        title.includes("Dividend Yields") ||
        title.includes("股息率")
      ) {
        data.dividendYields = parseDividendYieldRows(section.lines);
      } else if (title.includes("ETF Premium") || title.includes("ETF溢价")) {
        data.etfPremiums = parseEtfPremiumRows(section.lines);
      } else if (
        // Check the week section first: its title contains "Market Turnover".
        title.includes("Market Turnover Week") ||
        title.includes("两市成交周")
      ) {
        turnoverWeek = parseMarketTurnoverWeekRows(section.lines);
      } else if (
        title.includes("Market Turnover") ||
        title.includes("两市成交")
      ) {
        marketTurnover = parseMarketTurnoverRow(section.lines);
      }
    }

    if (marketTurnover) {
      marketTurnover.week = turnoverWeek;
      data.marketTurnover = marketTurnover;
    }

    return data;
  }
}

export class MiscMarkdownSerializer {
  static serialize(data: MiscData): string {
    const parts: string[] = [];

    parts.push("# Stock Holdings\n");

    if (data.stockHoldings.length > 0) {
      parts.push(
        "| Name | Amount | Symbol | Shares | Price | Change% | Currency | FXRate | CostPrice | UpdatedAt |",
      );
      parts.push(
        "|------|--------|--------|--------|-------|---------|----------|--------|-----------|-----------|",
      );

      // Sort by CNY market value descending (primary ordering for the allocation view)
      const value = (h: StockHolding) =>
        convertCurrency(
          (h.shares ?? 0) > 0 && (h.price ?? 0) > 0
            ? (h.shares ?? 0) * (h.price ?? 0)
            : h.amount,
          h.currency ?? "CNY",
          "CNY",
          h.fxRate ?? 1,
        );
      const sorted = [...data.stockHoldings].sort((a, b) => value(b) - value(a));
      for (const h of sorted) {
        parts.push(
          `| ${h.name} | ${roundAmount(h.amount)} | ${h.symbol} | ${h.shares} | ${
            h.price ?? ""
          } | ${h.priceChangePercent ?? ""} | ${h.currency ?? "CNY"} | ${
            h.fxRate ?? 1
          } | ${h.costPrice ?? ""} | ${h.quoteTime ?? ""} |`,
        );
      }
      parts.push("");
    }

    // ---- Recurring expense rules ----
    if (data.recurringExpenses && data.recurringExpenses.length > 0) {
      parts.push("# Recurring Expenses\n");
      parts.push(
        "| Name | Amount | Category | Frequency | StartDate | EndDate | Note |",
      );
      parts.push(
        "|------|--------|----------|-----------|-----------|---------|------|",
      );
      const sorted = [...data.recurringExpenses].sort(
        (a, b) =>
          a.startDate.localeCompare(b.startDate) ||
          a.name.localeCompare(b.name),
      );
      for (const rule of sorted) {
        parts.push(
          `| ${rule.name} | ${rule.amount} | ${rule.category} | ${
            rule.frequency
          } | ${rule.startDate} | ${rule.endDate ?? ""} | ${rule.note ?? ""} |`,
        );
      }
      parts.push("");
    }

    // ---- Index Signal cache (single row) ----
    if (data.indexSignal) {
      const s = data.indexSignal;
      parts.push("# Index Signal\n");
      parts.push(
        "| IndexCode | Name | TradeDate | Close | MA250 | Deviation% | Zone | UpdatedAt | Live | Change% |",
      );
      parts.push(
        "|-----------|------|-----------|-------|-------|------------|------|-----------|------|---------|",
      );
      parts.push(
        `| ${s.indexCode} | ${s.indexName} | ${s.tradeDate} | ${s.close} | ${s.ma250} | ${s.deviation} | ${s.zone} | ${s.updatedAt} | ${s.live ? 1 : 0} | ${s.changePercent ?? ""} |`,
      );
      parts.push("");
    }

    // ---- TTM dividend yields cache (sorted by yield desc) ----
    if (data.dividendYields && data.dividendYields.length > 0) {
      parts.push("# Dividend Yields\n");
      parts.push(
        "| Name | Symbol | DivType | AnnualPeriod | InterimPeriod | TTM | Price | Yield% | Pending | UpdatedAt |",
      );
      parts.push(
        "|------|--------|---------|--------------|---------------|-----|-------|--------|---------|-----------|",
      );
      const sorted = [...data.dividendYields].sort(
        (a, b) => b.yieldPct - a.yieldPct,
      );
      for (const r of sorted) {
        parts.push(
          `| ${r.name} | ${r.symbol} | ${r.divType} | ${r.annualPeriod} | ${
            r.interimPeriod ?? ""
          } | ${r.ttmPerShare} | ${r.price} | ${r.yieldPct} | ${
            r.pendingAnnual ?? ""
          } | ${r.updatedAt} |`,
        );
      }
      parts.push("");
    }

    // ---- ETF premium cache (sorted by premium asc) ----
    if (data.etfPremiums && data.etfPremiums.length > 0) {
      parts.push("# ETF Premiums\n");
      parts.push("| Code | Name | Price | Premium% | Fee% | Scale | UpdatedAt |");
      parts.push("|------|------|-------|----------|------|-------|-----------|");
      const sorted = [...data.etfPremiums].sort(
        (a, b) => a.premium - b.premium,
      );
      for (const r of sorted) {
        parts.push(
          `| ${r.code} | ${r.name} | ${r.price} | ${r.premium} | ${r.fee} | ${r.scale} | ${r.updatedAt} |`,
        );
      }
      parts.push("");
    }

    // ---- A-share / Hang Seng TECH turnover cache ----
    if (data.marketTurnover) {
      const s = data.marketTurnover;
      parts.push("# Market Turnover\n");
      parts.push(
        "| TradeDate | AShare(100M) | PrevAShare(100M) | Change% | Basis | HsTech(100M HKD) | UpdatedAt | Live |",
      );
      parts.push(
        "|-----------|--------------|------------------|---------|-------|------------------|-----------|------|",
      );
      parts.push(
        `| ${s.tradeDate} | ${s.aShareYi} | ${s.prevAShareYi ?? ""} | ${
          s.aShareChangePct ?? ""
        } | ${s.compareBasis} | ${s.hsTechYi ?? ""} | ${s.updatedAt} | ${
          s.live ? 1 : 0
        } |`,
      );
      parts.push("");

      if (s.week && s.week.length > 0) {
        parts.push("# Market Turnover Week\n");
        parts.push("| Date | AShare(100M) |");
        parts.push("|------|--------------|");
        const sorted = [...s.week].sort((a, b) =>
          a.date.localeCompare(b.date),
        );
        for (const day of sorted) {
          parts.push(`| ${day.date} | ${day.aShareYi} |`);
        }
        parts.push("");
      }
    }

    return parts.join("\n");
  }
}
